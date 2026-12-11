/**
 * Searching the flyers for anything: which of our items a result is, and an
 * order that makes "is this cheap?" easy to read.
 */
import { keywords, matchesProduct } from "./match";
import type { NormalizedPrice } from "./prices";
import type { Kind } from "./units";

export type RuleLookup = (productId: number, flyerKey: string) => string | undefined;

/**
 * The item a flyer result most likely is: "confirmed" decisions first, then
 * name matches (respecting "not this item"), preferring the item the search
 * was for and then the most specific name ("Chicken Thighs" over "Chicken").
 */
export function bestProductFor<T extends { id: number; name: string }>(
  flyerName: string,
  key: string,
  products: T[],
  ruleOf: RuleLookup,
  query?: string,
): T | null {
  let best: T | null = null;
  let bestScore = -1;
  for (const p of products) {
    const rule = ruleOf(p.id, key);
    if (rule === "rejected") continue;
    if (rule !== "confirmed" && !matchesProduct(flyerName, p.name)) continue;
    const score = (rule === "confirmed" ? 1000 : 0) + (query && matchesProduct(query, p.name) ? 100 : 0) + keywords(p.name).length;
    if (score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Cheapest first, comparing like with like: results are grouped by how they're
 * priced (the most common first: per kg, per L or each), then by unit price.
 */
export function sortByUnitPrice<T extends { price: NormalizedPrice }>(items: T[]): T[] {
  const freq = new Map<Kind, number>();
  for (const i of items) freq.set(i.price.kind, (freq.get(i.price.kind) ?? 0) + 1);
  const order: Kind[] = ["mass", "volume", "count"];
  return [...items].sort(
    (a, b) =>
      freq.get(b.price.kind)! - freq.get(a.price.kind)! ||
      order.indexOf(a.price.kind) - order.indexOf(b.price.kind) ||
      a.price.centsPerCanonical - b.price.centsPerCanonical,
  );
}
