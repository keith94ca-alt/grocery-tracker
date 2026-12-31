/**
 * "Where to buy this week": group what's left on the list by the store with a
 * good special, and send the rest to wherever you usually pay least.
 */
import type { Verdict } from "./verdict";

export interface PlanInput {
  name: string;
  special: { storeName: string; verdict: Verdict; delta: number | null; validTo?: string | null } | null;
  usualStore: string | null;
}

export interface StorePlan {
  storeName: string;
  items: { name: string; delta: number | null; validTo?: string | null }[];
}

export interface ShoppingPlan {
  /** Stores with good specials (or the only price we know), most items first, then biggest saving. */
  specials: StorePlan[];
  /** Items with no good special, grouped by where you usually pay least. */
  usual: StorePlan[];
  /** Items with neither a good special nor a usual store. */
  unknown: string[];
}

type Entry = { store: string; name: string; delta: number | null; validTo?: string | null };

function group(entries: Entry[]): StorePlan[] {
  const map = new Map<string, StorePlan>();
  for (const e of entries) {
    const p = map.get(e.store) ?? { storeName: e.store, items: [] };
    p.items.push(e.validTo !== undefined ? { name: e.name, delta: e.delta, validTo: e.validTo } : { name: e.name, delta: e.delta });
    map.set(e.store, p);
  }
  const saving = (p: StorePlan) => p.items.reduce((s, i) => s + (i.delta ?? 0), 0);
  return [...map.values()].sort(
    (a, b) => b.items.length - a.items.length || saving(a) - saving(b) || a.storeName.localeCompare(b.storeName),
  );
}

export function buildPlan(rows: PlanInput[]): ShoppingPlan {
  const specials: Entry[] = [];
  const usual: Entry[] = [];
  const unknown: string[] = [];
  for (const r of rows) {
    if (r.special && r.special.verdict === "good") specials.push({ store: r.special.storeName, name: r.name, delta: r.special.delta, validTo: r.special.validTo ?? null });
    else if (r.usualStore) usual.push({ store: r.usualStore, name: r.name, delta: null });
    // Never bought, so nothing to compare with, but it is in a flyer: that's where to get it.
    else if (r.special) specials.push({ store: r.special.storeName, name: r.name, delta: null, validTo: r.special.validTo ?? null });
    else unknown.push(r.name);
  }
  return { specials: group(specials), usual: group(usual), unknown };
}
