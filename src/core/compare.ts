/**
 * "Where is it cheapest this week?" Every flyer item for the same thing, in
 * one unit, cheapest first. All of them, not one per store: a store can have
 * bone-in and boneless, fresh and frozen, and the photos tell them apart.
 */
import { type NormalizedPrice, toKind } from "./prices";
import type { Kind } from "./units";

export interface Ranked<T> {
  storeName: string;
  item: T;
  /** in the comparison's unit */
  price: NormalizedPrice;
  /** price / cheapest - 1: 0 for the cheapest, 0.19 = 19% more */
  vsCheapest: number;
}

export interface Comparison<T> {
  /** what everything is compared per: kg, L or item */
  kind: Kind;
  rows: Ranked<T>[];
  /** how many different stores are in `rows` */
  storeCount: number;
  /** matching items that can't be priced that way (e.g. a meal kit with no weight) */
  notComparable: T[];
}

const ORDER: Kind[] = ["mass", "volume", "count"];

/** The way most of these prices are stated (ties: per kg, then per L, then each). */
export function dominantKind(prices: NormalizedPrice[]): Kind | null {
  if (prices.length === 0) return null;
  const count = (k: Kind) => prices.filter((p) => p.kind === k).length;
  return ORDER.reduce((best, k) => (count(k) > count(best) ? k : best), ORDER[0]!);
}

/**
 * Rank the items in one unit. Packs of unknown size ("$10.00, up to 925 g")
 * don't get a say in which unit, and are only ranked per item when nothing in
 * the flyers states a size.
 */
export function compareItems<T extends { storeName: string; price: NormalizedPrice; sizeKnown?: boolean }>(items: T[], kind?: Kind): Comparison<T> | null {
  const k = kind ?? dominantKind(items.filter((i) => i.sizeKnown !== false).map((i) => i.price)) ?? dominantKind(items.map((i) => i.price));
  if (!k) return null;
  const rows: Ranked<T>[] = [];
  const notComparable: T[] = [];
  for (const item of items) {
    const price = toKind(item.price, k);
    if (price) rows.push({ storeName: item.storeName, item, price, vsCheapest: 0 });
    else notComparable.push(item);
  }
  rows.sort((a, b) => a.price.centsPerCanonical - b.price.centsPerCanonical || a.storeName.localeCompare(b.storeName));
  const cheapest = rows[0]?.price.centsPerCanonical;
  if (cheapest) for (const r of rows) r.vsCheapest = r.price.centsPerCanonical / cheapest - 1;
  return { kind: k, rows, storeCount: new Set(rows.map((r) => r.storeName)).size, notComparable };
}

/** The cheapest row from a different store than the cheapest one ("the next cheapest store"). */
export function nextStore<T>(c: Comparison<T>): Ranked<T> | null {
  const top = c.rows[0];
  return (top && c.rows.find((r) => r.storeName !== top.storeName)) ?? null;
}
