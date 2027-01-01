/**
 * "Thursday deals": one phone notification per flyer week listing the good
 * deals on things the household buys.
 *
 * A good deal is exactly what Specials lists under "Good deals": a product's
 * best (non-bulk) special this week whose verdict is "good", i.e. at least
 * `sameBand` (±5% by default) below the household's usual price (lowest regular
 * local price paid in the last `windowMonths`). Products with nothing to compare
 * against ("new"/"unknown") never count.
 */
import { formatDelta, type Verdict } from "./verdict";

export interface DealInput {
  name: string;
  best: { storeName: string; judgement: { verdict: Verdict; delta: number | null } } | null;
}

export interface Deal {
  name: string;
  storeName: string;
  /** negative: cheaper than usual */
  delta: number;
}

/** The good deals, biggest saving first. */
export function pickDeals(products: Iterable<DealInput>): Deal[] {
  const deals: Deal[] = [];
  for (const p of products) {
    const j = p.best?.judgement;
    if (!p.best || !j || j.verdict !== "good" || j.delta === null) continue;
    deals.push({ name: p.name, storeName: p.best.storeName, delta: j.delta });
  }
  return deals.sort((a, b) => a.delta - b.delta || a.name.localeCompare(b.name));
}

export interface PushPayload {
  title: string;
  body: string;
  /** opened when the notification is tapped */
  url: string;
  tag: string;
}

const SHOWN = 3;

/** "4 good deals: chicken thighs −22% at No Frills, butter −15% at Costco, eggs −8% at Metro…" */
export function digestText(deals: Deal[]): string | null {
  if (deals.length === 0) return null;
  const shown = deals.slice(0, SHOWN).map((d) => `${d.name} ${formatDelta(d.delta)} at ${d.storeName}`);
  const more = deals.length > SHOWN ? "…" : "";
  return `${deals.length} good deal${deals.length === 1 ? "" : "s"}: ${shown.join(", ")}${more}`;
}

export function digestPayload(deals: Deal[]): PushPayload | null {
  const body = digestText(deals);
  return body ? { title: "Thursday deals", body, url: "/specials", tag: "thursday-deals" } : null;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * The weekly digest goes out with the new week's flyers: Thursday, or Friday
 * if the app was down or the fetch kept failing. A phone that turns the toggle
 * on later in the week waits for next Thursday (the test button works anytime).
 */
export function inDigestWindow(weekStart: string, today: string): boolean {
  return today >= weekStart && today <= addDays(weekStart, 1);
}

export interface DigestSub {
  id: number;
  lastDigestWeek: string | null;
}

export type SendOutcome = "sent" | "gone" | "failed";

/** Where subscriptions live (the database in the app, a Map in tests). */
export interface DigestStore {
  /** subscriptions not yet sent `week`'s digest */
  due(week: string): Promise<DigestSub[]>;
  /** mark as sent for `week` unless it already was; false = someone else got there first */
  claim(id: number, week: string): Promise<boolean>;
  /** undo a claim after a failed send, so the next run tries again */
  release(id: number, previous: string | null): Promise<void>;
  /** the push service says this subscription is gone */
  drop(id: number): Promise<void>;
}

export interface DigestResult {
  week: string;
  deals: number;
  sent: number;
  dropped: number;
  failed: number;
}

/**
 * Send `week`'s digest to every subscription that hasn't had it. Each phone is
 * claimed (persisted) before sending, so reruns, restarts and overlapping runs
 * never send twice. Nothing is sent, and nothing claimed, when there are no deals.
 */
export async function runDigest(opts: {
  week: string;
  deals: Deal[];
  store: DigestStore;
  send: (sub: DigestSub, payload: PushPayload) => Promise<SendOutcome>;
}): Promise<DigestResult> {
  const { week, deals, store, send } = opts;
  const result: DigestResult = { week, deals: deals.length, sent: 0, dropped: 0, failed: 0 };
  const payload = digestPayload(deals);
  if (!payload) return result;
  for (const sub of await store.due(week)) {
    if (sub.lastDigestWeek === week || !(await store.claim(sub.id, week))) continue;
    const outcome = await send(sub, payload);
    if (outcome === "sent") result.sent++;
    else if (outcome === "gone") {
      await store.drop(sub.id);
      result.dropped++;
    } else {
      await store.release(sub.id, sub.lastDigestWeek);
      result.failed++;
    }
  }
  return result;
}
