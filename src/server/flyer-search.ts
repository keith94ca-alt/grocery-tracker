import "server-only";
import { type FlyerItem, dealUrl, packLabel, toFlyerItem } from "@/core/flyer";
import { MANUAL_PREFIX } from "@/core/manual-flyer";
import type { UnitCode } from "@/core/units";
import { type Comparison, compareItems } from "@/core/compare";
import { bestProductFor, sortByUnitPrice } from "@/core/flyer-search";
import { includedFlyerStores } from "@/core/flyer-stores";
import { isRunning } from "@/core/flyer-week";
import { flyerKey, matchesProduct } from "@/core/match";
import { findByName, nameKey } from "@/core/names";
import type { NormalizedPrice, PackSize } from "@/core/prices";
import { type Baseline, type Judgement, judge } from "@/core/verdict";
import { db } from "./db";
import { searchFlipp } from "./flipp";
import { currentWeek, normalizeQuery, saveFlyerItems } from "./flyers";
import { flyerPrice, priceProducts, sizeOverride } from "./pricing";
import type { AppSettings } from "./settings";

const TTL_MS = 30 * 60 * 1000;
const MAX_CACHED = 100;
const cache = new Map<string, { at: number; items: FlyerItem[] }>();

export interface FlyerSearchResult {
  key: string;
  name: string;
  storeName: string;
  storeLogo: string | null;
  priceText: string;
  priceCents: number;
  price: NormalizedPrice;
  sizeKnown: boolean;
  /** to remember a size for it (flyers.ts setFlyerSize) */
  flyerKey: string;
  /** the size the household entered for it, if any */
  sizeOverride: PackSize | null;
  saleStory: string | null;
  regularCents: number | null;
  validTo: string | null;
  imageUrl: string | null;
  flippUrl: string;
  /** the item we buy that this is, if any */
  product: { id: number; name: string; onList: boolean } | null;
  judgement: Judgement | null;
  /** "18.14 kg" when the price is for a pack of that size */
  pack: string | null;
  /** it's the thing searched for (not just something Flipp thought was related) */
  matches: boolean;
}

export interface SearchItem {
  id: number;
  name: string;
  baseline: Baseline | null;
  packSize: PackSize | null;
}

export interface FlyerSearch {
  query: string;
  results: FlyerSearchResult[];
  /** every flyer item that is the thing searched for, in one unit, cheapest first */
  comparison: Comparison<FlyerSearchResult> | null;
  /** our own items matching the search, with what we usually pay */
  items: SearchItem[];
  /** the one item of ours this search is for, if it's clearly one */
  usual: SearchItem | null;
  error: string | null;
}

async function fetchFlyers(query: string, weekId: number, postalCode: string): Promise<FlyerItem[]> {
  const key = `${weekId}|${postalCode}|${query}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.items;
  const items = (await searchFlipp(query, postalCode)).map(toFlyerItem).filter((i) => i !== null);
  // Keep them as flyer history and let our items match them too.
  await saveFlyerItems(weekId, items).catch((e) => console.warn("[flyers] saving search results:", String(e)));
  cache.set(key, { at: Date.now(), items });
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
  return items;
}

/** This week's hand-posted flyer items whose name has the search in it. */
async function manualMatches(weekId: number, query: string): Promise<FlyerItem[]> {
  const rows = await db.flyerItem.findMany({ where: { weekId, flippId: { startsWith: MANUAL_PREFIX } } });
  return rows
    .filter((r) => matchesProduct(r.name, query) || nameKey(r.name).includes(nameKey(query)))
    .map((r) => ({
      flippId: r.flippId,
      name: r.name,
      storeName: r.storeName,
      priceText: r.priceText,
      parsed: { input: { priceCents: r.priceCents, quantity: r.quantity, unit: r.unit as UnitCode }, source: "item" as const, sizeKnown: r.sizeKnown },
      normalized: { kind: r.kind as NormalizedPrice["kind"], centsPerCanonical: r.centsPerCanonical },
      saleStory: r.saleStory,
      validFrom: r.validFrom,
      validTo: r.validTo,
      imageUrl: r.imageUrl,
      pageUrl: r.pageUrl,
      merchantLogo: r.merchantLogo,
      regularCents: r.regularCents,
      multiBuy: r.multiBuy,
    }));
}

/** Search this week's flyers for anything, judged against what we pay when it's something we buy. */
export async function searchFlyers(rawQuery: string, settings: AppSettings): Promise<FlyerSearch> {
  const query = normalizeQuery(rawQuery).slice(0, 80);
  const empty: FlyerSearch = { query, results: [], comparison: null, items: [], usual: null, error: null };
  if (query.length < 2) return empty;

  const week = await currentWeek(settings.postalCode);
  const [pricing, rules, sizes, list] = await Promise.all([
    priceProducts(null, settings, { withFlyers: false }),
    db.matchRule.findMany(),
    db.flyerSize.findMany(),
    db.listItem.findMany({ where: { checked: false }, select: { productId: true } }),
  ]);
  const products = [...pricing.values()].map((p) => ({ id: p.productId, name: p.name, pricing: p }));
  const items = products
    .filter((p) => matchesProduct(query, p.name) || nameKey(p.name).includes(nameKey(query)))
    .slice(0, 4)
    .map((p) => ({ id: p.id, name: p.name, baseline: p.pricing.baseline, packSize: p.pricing.packSize }));
  const usual = items.length === 1 ? items[0]! : (findByName(items, query, { loose: true }) ?? null);

  let found: FlyerItem[];
  try {
    found = await fetchFlyers(query, week.id, week.postalCode);
  } catch (e) {
    console.warn("[flyers] search failed:", String(e));
    return { ...empty, items, usual, error: "Couldn't reach Flipp. Check your connection and try again." };
  }
  // Flyers posted by hand (stores Flipp doesn't carry) are only in our database.
  found = [...found, ...(await manualMatches(week.id, query))];

  const included = includedFlyerStores([...new Set(found.map((i) => i.storeName))], settings.flyerStores);
  const ruleMap = new Map(rules.map((r) => [`${r.productId}|${r.flyerKey}`, r.status]));
  const sizeMap = new Map(sizes.map((s) => [`${s.flyerKey}|${s.storeName}`, s]));
  const onList = new Set(list.map((l) => l.productId));
  const now = new Date();
  const seen = new Set<string>();
  const results: FlyerSearchResult[] = [];
  for (const it of found) {
    if (!included.has(it.storeName) || !isRunning(it.validFrom, it.validTo, now)) continue;
    const key = flyerKey(it.name);
    const dedupe = `${it.storeName}|${key}|${it.parsed.input.priceCents}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const override = sizeOverride(sizeMap.get(`${key}|${it.storeName}`));
    const price = flyerPrice(
      { ...it.parsed.input, kind: it.normalized.kind, centsPerCanonical: it.normalized.centsPerCanonical },
      override,
    );
    const match = bestProductFor(it.name, key, products, (pid, k) => ruleMap.get(`${pid}|${k}`), query);
    results.push({
      key: String(it.flippId),
      name: it.name,
      storeName: it.storeName,
      storeLogo: it.merchantLogo,
      priceText: it.priceText,
      priceCents: it.parsed.input.priceCents,
      price,
      sizeKnown: it.parsed.sizeKnown || override !== null,
      flyerKey: key,
      sizeOverride: override,
      saleStory: it.saleStory,
      regularCents: it.regularCents,
      validTo: it.validTo,
      imageUrl: it.imageUrl,
      flippUrl: dealUrl(it.flippId, it.name, settings.postalCode, it.pageUrl),
      product: match ? { id: match.id, name: match.name, onList: onList.has(match.id) } : null,
      judgement: match ? judge(price, match.pricing.baseline, settings.verdict, match.pricing.packSize) : null,
      pack: packLabel(it.parsed.input, it.multiBuy),
      matches: matchesProduct(it.name, query),
    });
  }
  const sorted = sortByUnitPrice(results);
  return { query, results: sorted, comparison: compareItems(sorted.filter((r) => r.matches)), items, usual, error: null };
}
