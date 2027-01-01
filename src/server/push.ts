import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { localDate } from "@/core/dates";
import { flyerWeekStart } from "@/core/flyer-week";
import { FLYER_PARSER_VERSION } from "@/core/flyer";
import { type DigestResult, type DigestStore, type PushPayload, type SendOutcome, digestPayload, inDigestWindow, pickDeals, runDigest } from "@/core/push-digest";
import { db } from "./db";
import { UserError } from "./errors";
import { currentWeek, normalizeQuery, wantedQueries } from "./flyers";
import { priceProducts } from "./pricing";
import { getSetting, getSettings } from "./settings";

/** More than the household will ever need; stops the open API being used to fill the table. */
const MAX_SUBSCRIPTIONS = 20;

interface PushConfig {
  publicKey: string;
  /** passed with every send (kept in memory only, never logged or returned) */
  vapid: { subject: string; publicKey: string; privateKey: string };
}

const g = globalThis as unknown as { __push?: PushConfig | null };

/**
 * VAPID keys from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT. Without
 * them (or with unusable ones) push is off and everything else works as usual.
 */
export function pushConfig(): PushConfig | null {
  if (g.__push !== undefined) return g.__push;
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) {
    g.__push = null;
  } else {
    try {
      setVapidDetails(subject, publicKey, privateKey); // throws on unusable keys
      g.__push = { publicKey, vapid: { subject, publicKey, privateKey } };
    } catch (e) {
      console.warn("[push] VAPID keys unusable, push is off:", e instanceof Error ? e.message : String(e));
      g.__push = null;
    }
  }
  return g.__push;
}

interface SubscriptionJson {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export function parseSubscription(raw: unknown): SubscriptionJson {
  const s = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = typeof s?.endpoint === "string" ? s.endpoint : "";
  const p256dh = s?.keys?.p256dh;
  const auth = s?.keys?.auth;
  let url: URL | null = null;
  try {
    url = new URL(endpoint);
  } catch {
    url = null;
  }
  if (!url || url.protocol !== "https:" || endpoint.length > 2000) throw new UserError("Not a push subscription");
  if (typeof p256dh !== "string" || typeof auth !== "string" || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
    throw new UserError("Not a push subscription");
  }
  return { endpoint, keys: { p256dh, auth } };
}

export async function saveSubscription(raw: unknown) {
  const sub = parseSubscription(raw);
  const existing = await db.pushSubscription.findUnique({ where: { endpoint: sub.endpoint } });
  if (existing) {
    await db.pushSubscription.update({ where: { id: existing.id }, data: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
    return;
  }
  if ((await db.pushSubscription.count()) >= MAX_SUBSCRIPTIONS) throw new UserError("Too many phones have notifications on");
  await db.pushSubscription.create({ data: { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
}

export async function removeSubscription(endpoint: unknown) {
  if (typeof endpoint !== "string" || !endpoint) throw new UserError("Missing endpoint");
  await db.pushSubscription.deleteMany({ where: { endpoint } });
}

export async function isSubscribed(endpoint: string) {
  return (await db.pushSubscription.count({ where: { endpoint } })) > 0;
}

/** Status codes that mean the subscription no longer exists. */
const GONE = new Set([404, 410]);

async function sendTo(sub: { endpoint: string; p256dh: string; auth: string }, payload: PushPayload): Promise<SendOutcome> {
  const config = pushConfig();
  if (!config) return "failed";
  try {
    await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
      vapidDetails: config.vapid,
      TTL: 24 * 60 * 60,
      urgency: "normal",
      topic: payload.tag,
    });
    return "sent";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status !== undefined && GONE.has(status)) return "gone";
    console.warn(`[push] send failed (${status ?? "no status"}):`, e instanceof Error ? e.message : String(e));
    return "failed";
  }
}

/** This week's good deals, the same ones Specials lists under "Good deals". */
export async function currentDeals() {
  return pickDeals((await priceProducts(null, await getSettings())).values());
}

const dbStore: DigestStore = {
  due: (week) =>
    db.pushSubscription.findMany({
      where: { OR: [{ lastDigestWeek: null }, { lastDigestWeek: { not: week } }] },
      select: { id: true, lastDigestWeek: true },
    }),
  // Conditional update = an atomic claim, persisted before anything is sent.
  claim: async (id, week) =>
    (
      await db.pushSubscription.updateMany({
        where: { id, OR: [{ lastDigestWeek: null }, { lastDigestWeek: { not: week } }] },
        data: { lastDigestWeek: week, lastSentAt: new Date() },
      })
    ).count === 1,
  release: async (id, previous) => {
    await db.pushSubscription.updateMany({ where: { id }, data: { lastDigestWeek: previous } });
  },
  drop: async (id) => {
    await db.pushSubscription.deleteMany({ where: { id } });
  },
};

/**
 * Has this week's flyer fetch finished? Every wanted search has run with the
 * current parser; failed ones only hold the digest until midday Thursday
 * (they're retried every 30 min, and one missing store shouldn't stop it).
 */
async function flyersReady(now: Date): Promise<boolean> {
  if ((await getSetting("flyerParser")) !== String(FLYER_PARSER_VERSION)) return false;
  const week = await currentWeek();
  const [wanted, done] = await Promise.all([wantedQueries(), db.flyerQuery.findMany({ where: { weekId: week.id } })]);
  const byQuery = new Map(done.map((q) => [q.query, q]));
  if (wanted.some((q) => !byQuery.has(normalizeQuery(q)))) return false;
  const failed = wanted.some((q) => !byQuery.get(normalizeQuery(q))!.ok);
  const hour = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "2-digit", hourCycle: "h23" }).format(now));
  return !failed || localDate(now) > week.weekStart || hour >= 12;
}

/**
 * The weekly send, run by the flyer scheduler after each refresh. Cheap when
 * every phone already has this week's digest or it isn't Thursday/Friday.
 */
export async function maybeSendWeeklyDigest(now: Date = new Date(), { anyDay = false } = {}): Promise<DigestResult | null> {
  if (!pushConfig()) return null;
  const week = flyerWeekStart(now);
  if (!anyDay && !inDigestWindow(week, localDate(now))) return null;
  if ((await dbStore.due(week)).length === 0) return null;
  if (!(await flyersReady(now))) return null;
  const deals = await currentDeals();
  const subs = new Map((await db.pushSubscription.findMany()).map((s) => [s.id, s]));
  const result = await runDigest({
    week,
    deals,
    store: dbStore,
    send: (s, payload) => {
      const row = subs.get(s.id);
      return row ? sendTo(row, payload) : Promise.resolve("gone");
    },
  });
  console.log(`[push] week ${week}: ${result.deals} good deals, sent ${result.sent}, dropped ${result.dropped}, failed ${result.failed}`);
  return result;
}

/** Settings' test button: send to this phone now, whatever was sent this week (doesn't count toward the weekly one). */
export async function sendTest(endpoint: unknown): Promise<{ sent: boolean; deals: number; gone?: boolean }> {
  if (!pushConfig()) throw new UserError("Notifications aren't set up on this server");
  if (typeof endpoint !== "string" || !endpoint) throw new UserError("Missing endpoint");
  const sub = await db.pushSubscription.findUnique({ where: { endpoint } });
  if (!sub) throw new UserError("This phone isn't signed up. Turn Thursday deals off and on again.");
  const deals = await currentDeals();
  const payload: PushPayload = digestPayload(deals) ?? {
    title: "Thursday deals",
    body: "Notifications work. No good deals on your items this week.",
    url: "/specials",
    tag: "thursday-deals",
  };
  const outcome = await sendTo(sub, { ...payload, tag: "thursday-deals-test" });
  if (outcome === "gone") {
    await db.pushSubscription.deleteMany({ where: { id: sub.id } });
    return { sent: false, deals: deals.length, gone: true };
  }
  if (outcome === "failed") throw new UserError("The push service didn't take it. Try again in a minute.");
  return { sent: true, deals: deals.length };
}
