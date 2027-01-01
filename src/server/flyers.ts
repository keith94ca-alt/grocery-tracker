import "server-only";
import { FLYER_PARSER_VERSION, type FlyerItem, toFlyerItem } from "@/core/flyer";
import { flyerWeekStart, isRunning } from "@/core/flyer-week";
import { includedFlyerStores } from "@/core/flyer-stores";
import { MANUAL_PREFIX } from "@/core/manual-flyer";
import { flyerKey } from "@/core/match";
import { logoKey } from "@/core/store-icons";
import { db } from "./db";
import { mapLimit, searchFlipp } from "./flipp";
import { getSetting, getSettings, setSetting } from "./settings";

const CONCURRENCY = 3;
/** Failed searches are retried after this long. */
const RETRY_FAILED_MS = 30 * 60 * 1000;

export function normalizeQuery(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, " ");
}

export async function currentWeek(postalCode?: string) {
  const postal = postalCode ?? (await getSettings()).postalCode;
  const weekStart = flyerWeekStart();
  return db.flyerWeek.upsert({
    where: { weekStart_postalCode: { weekStart, postalCode: postal } },
    update: {},
    create: { weekStart, postalCode: postal },
  });
}

/** Search text for everything we care about: every product and every open list item. */
export async function wantedQueries(): Promise<string[]> {
  const [products, list] = await Promise.all([
    db.product.findMany({ select: { name: true } }),
    db.listItem.findMany({ where: { checked: false }, select: { name: true } }),
  ]);
  return [...new Set([...products, ...list].map((p) => normalizeQuery(p.name)).filter(Boolean))];
}

export interface RefreshResult {
  weekStart: string;
  searched: number;
  failed: number;
  items: number;
}

// Shared by the whole process: pages, actions and the scheduler are separate bundles.
const g = globalThis as unknown as { __flyers?: { chain: Promise<unknown>; waiting: number; lastCheck: number } };
const state = (g.__flyers ??= { chain: Promise.resolve(), waiting: 0, lastCheck: 0 });

/** Is a flyer fetch running or waiting right now? */
export const isFetching = () => state.waiting > 0;

/** Run the Flipp searches this week still needs (or all of them with `force`). Refreshes run one after another. */
export function ensureFlyerQueries(queries: string[], opts: { force?: boolean } = {}): Promise<RefreshResult> {
  state.waiting++;
  const run = state.chain.then(() => runQueries(queries, opts)).finally(() => state.waiting--);
  state.chain = run.catch(() => undefined);
  return run;
}

/**
 * Fire-and-forget: make sure this week's flyers are fetched for everything we
 * buy. Cheap to call often (checks at most every `minGapMs`).
 */
export function maybeRefreshFlyers(minGapMs = 5 * 60 * 1000): Promise<void> {
  if (Date.now() - state.lastCheck < minGapMs) return Promise.resolve();
  state.lastCheck = Date.now();
  return refreshFlyers()
    .then((r) => {
      if (r.searched > 0) console.log(`[flyers] week ${r.weekStart}: ${r.searched} searches, ${r.items} items, ${r.failed} failed`);
    })
    .catch((e) => console.warn("[flyers]", String(e)));
}

async function runQueries(queries: string[], { force = false }: { force?: boolean }): Promise<RefreshResult> {
  const week = await currentWeek();
  const done = await db.flyerQuery.findMany({ where: { weekId: week.id } });
  const byQuery = new Map(done.map((q) => [q.query, q]));
  const todo = [...new Set(queries.map(normalizeQuery).filter(Boolean))].filter((q) => {
    if (force) return true;
    const prev = byQuery.get(q);
    return !prev || (!prev.ok && Date.now() - prev.fetchedAt.getTime() > RETRY_FAILED_MS);
  });

  let failed = 0;
  let items = 0;
  await mapLimit(todo, CONCURRENCY, async (query) => {
    try {
      const raw = await searchFlipp(query, week.postalCode);
      const parsed = raw.map(toFlyerItem).filter((i) => i !== null);
      await saveFlyerItems(week.id, parsed);
      items += parsed.length;
      await db.flyerQuery.upsert({
        where: { weekId_query: { weekId: week.id, query } },
        update: { ok: true, itemCount: parsed.length, fetchedAt: new Date() },
        create: { weekId: week.id, query, ok: true, itemCount: parsed.length },
      });
    } catch (e) {
      failed++;
      console.warn(`[flyers] ${String(e)}`);
      await db.flyerQuery.upsert({
        where: { weekId_query: { weekId: week.id, query } },
        update: { ok: false, fetchedAt: new Date() },
        create: { weekId: week.id, query, ok: false },
      });
    }
  });
  if (todo.length > 0) invalidateStoreLogos();
  return { weekStart: week.weekStart, searched: todo.length, failed, items };
}

/** Store flyer items for a week (upsert by Flipp id), so they can be matched and kept as history. */
export async function saveFlyerItems(weekId: number, parsed: FlyerItem[]) {
  for (const f of parsed) {
    const data = {
      name: f.name,
      flyerKey: flyerKey(f.name),
      storeName: f.storeName,
      priceText: f.priceText,
      priceCents: f.parsed.input.priceCents,
      quantity: f.parsed.input.quantity,
      unit: f.parsed.input.unit,
      kind: f.normalized.kind,
      centsPerCanonical: f.normalized.centsPerCanonical,
      sizeKnown: f.parsed.sizeKnown,
      saleStory: f.saleStory,
      validFrom: f.validFrom,
      validTo: f.validTo,
      imageUrl: f.imageUrl,
      pageUrl: f.pageUrl,
      merchantLogo: f.merchantLogo,
      regularCents: f.regularCents,
      multiBuy: f.multiBuy,
      readAt: new Date(),
    };
    await db.flyerItem.upsert({
      where: { weekId_flippId: { weekId, flippId: String(f.flippId) } },
      update: data,
      create: { weekId, flippId: String(f.flippId), ...data },
    });
  }
}

let logoCache: { at: number; logos: Record<string, string> } | null = null;

export function invalidateStoreLogos() {
  logoCache = null;
}

/** Flipp's logo for every store seen in the flyers, keyed by logoKey(name); newest wins. */
export async function getStoreLogos(): Promise<Record<string, string>> {
  if (logoCache && Date.now() - logoCache.at < 10 * 60 * 1000) return logoCache.logos;
  const rows = await db.flyerItem.findMany({
    where: { merchantLogo: { not: null } },
    select: { storeName: true, merchantLogo: true },
    distinct: ["storeName"],
    orderBy: { id: "desc" },
  });
  const logos: Record<string, string> = {};
  for (const r of rows) if (r.merchantLogo) logos[logoKey(r.storeName)] ??= r.merchantLogo;
  logoCache = { at: Date.now(), logos };
  return logos;
}

export async function refreshFlyers(opts: { force?: boolean } = {}) {
  const queries = await wantedQueries();
  if (queries.length === 0 || (await getSetting("flyerParser")) === String(FLYER_PARSER_VERSION)) return ensureFlyerQueries(queries, opts);
  // The way flyers are read has changed: fetch this week again and drop what the old rules stored.
  const week = await currentWeek();
  const started = new Date();
  const r = await ensureFlyerQueries(queries, { force: true });
  if (r.failed === 0) {
    // Flyers posted by hand (core/manual-flyer) aren't refetched from Flipp, so they stay.
    await db.flyerItem.deleteMany({
      where: { weekId: week.id, NOT: { flippId: { startsWith: MANUAL_PREFIX } }, OR: [{ readAt: null }, { readAt: { lt: started } }] },
    });
    await setSetting("flyerParser", String(FLYER_PARSER_VERSION));
  }
  return r;
}

/** This week's flyer items that are still valid, from included stores. */
export async function activeFlyerItems() {
  const settings = await getSettings();
  const week = await currentWeek(settings.postalCode);
  const all = await db.flyerItem.findMany({ where: { weekId: week.id } });
  const merchants = [...new Set(all.map((i) => i.storeName))].sort();
  const included = includedFlyerStores(merchants, settings.flyerStores);
  const now = new Date();
  const items = all.filter((i) => included.has(i.storeName) && isRunning(i.validFrom, i.validTo, now));
  return { week, items, merchants, included };
}

export async function flyerStatus() {
  const settings = await getSettings();
  const week = await currentWeek(settings.postalCode);
  const [queries, items] = await Promise.all([
    db.flyerQuery.findMany({ where: { weekId: week.id }, orderBy: { fetchedAt: "desc" } }),
    db.flyerItem.findMany({ where: { weekId: week.id }, select: { storeName: true } }),
  ]);
  const merchants = [...new Set(items.map((i) => i.storeName))].sort();
  return {
    weekStart: week.weekStart,
    postalCode: week.postalCode,
    searches: queries.length,
    failedSearches: queries.filter((q) => !q.ok).length,
    items: items.length,
    lastFetched: queries[0]?.fetchedAt ?? null,
    fetching: isFetching(),
    merchants,
    included: [...includedFlyerStores(merchants, settings.flyerStores)].sort(),
  };
}

export async function setMatchRule(productId: number, key: string, status: "confirmed" | "rejected" | null) {
  if (status === null) {
    await db.matchRule.deleteMany({ where: { productId, flyerKey: key } });
    return;
  }
  await db.matchRule.upsert({
    where: { productId_flyerKey: { productId, flyerKey: key } },
    update: { status },
    create: { productId, flyerKey: key, status },
  });
}

export async function setFlyerSize(key: string, storeName: string, size: { quantity: number; unit: string } | null) {
  if (!size) {
    await db.flyerSize.deleteMany({ where: { flyerKey: key, storeName } });
    return;
  }
  await db.flyerSize.upsert({
    where: { flyerKey_storeName: { flyerKey: key, storeName } },
    update: size,
    create: { flyerKey: key, storeName, ...size },
  });
}
