/**
 * "Where is it cheapest this week?" Every store's best price for the same
 * thing, in one unit, cheapest first.
 */
import { type NormalizedPrice, toKind } from "./prices";
import type { Kind } from "./units";

export interface StoreBest<T> {
  storeName: string;
  item: T;
  /** in the comparison's unit */
  price: NormalizedPrice;
  /** price / cheapest - 1: 0 for the cheapest store, 0.19 = 19% more */
  vsCheapest: number;
}

export interface StoreComparison<T> {
  /** what everything is compared per: kg, L or item */
  kind: Kind;
  stores: StoreBest<T>[];
  /** matching items that can't be priced that way (e.g. a meal kit with no weight) */
  notComparable: T[];
}

const ORDER: Kind[] = ["mass", "volume", "count"];

/** The way most of these prices are stated (ties: per kg, then per L, then each). */
export function dominantKind(prices: NormalizedPrice[]): Kind | null {
  if (prices.length === 0) return null;
  const count = (k: Kind) => prices.filter((p) => p.kind === k).length;
  return ORDER.reduce((best, k) => (count(k) > count(best) ? k : best), ORDER[0]!) ;
}

export function compareStores<T extends { storeName: string; price: NormalizedPrice }>(items: T[], kind?: Kind): StoreComparison<T> | null {
  const k = kind ?? dominantKind(items.map((i) => i.price));
  if (!k) return null;
  const best = new Map<string, StoreBest<T>>();
  const notComparable: T[] = [];
  for (const item of items) {
    const price = toKind(item.price, k);
    if (!price) {
      notComparable.push(item);
      continue;
    }
    const cur = best.get(item.storeName);
    if (!cur || price.centsPerCanonical < cur.price.centsPerCanonical) best.set(item.storeName, { storeName: item.storeName, item, price, vsCheapest: 0 });
  }
  const stores = [...best.values()].sort((a, b) => a.price.centsPerCanonical - b.price.centsPerCanonical || a.storeName.localeCompare(b.storeName));
  const cheapest = stores[0]?.price.centsPerCanonical;
  if (cheapest) for (const s of stores) s.vsCheapest = s.price.centsPerCanonical / cheapest - 1;
  return { kind: k, stores, notComparable };
}
