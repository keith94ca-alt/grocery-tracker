/**
 * What the shopping trip should cost if everything is bought where it's
 * cheapest right now, and afterwards how what was paid compares.
 */
import { type NormalizedPrice, type PackSize, type PriceInput, normalize, toKind } from "./prices";
import type { Amount } from "./quantity";
import { CANONICAL_BASE, type Kind, kindOf, toBase } from "./units";

export interface Offer {
  storeName: string;
  source: "special" | "usual" | "last";
  input: PriceInput;
  /** the price is per kg / lb / 100 g / L, so any amount can be bought */
  perUnit: boolean;
  /** packages the price is for ("2/$7" = 2) */
  multiBuy: number;
  /** known size of one package at this store */
  pack?: PackSize | null;
}

const PER_UNIT = [["kg", 1], ["lb", 1], ["g", 100], ["L", 1], ["mL", 100]] as const;
/** Was a logged price stated per kg / lb / 100 g / L / 100 mL (rather than for a pack)? */
export const statedPerUnit = (i: PriceInput) => PER_UNIT.some(([u, q]) => i.unit === u && i.quantity === q);

/** Cents for `amount` of something at this price, or null when the two can't be related. */
export function costOf(offer: Offer, amount: Amount): number | null {
  const price: NormalizedPrice = normalize(offer.input);
  const kind = kindOf(amount.unit);
  const onePackage = offer.input.unit === "each" && offer.source !== "special" ? price.centsPerCanonical : offer.input.priceCents / offer.multiBuy;
  if (kind === "count") {
    if (!offer.perUnit) return onePackage * amount.quantity;
    const each = toKind(price, "count", offer.pack);
    return each ? each.centsPerCanonical * amount.quantity : null;
  }
  const base = toBase(amount.quantity, amount.unit);
  if (offer.source === "special" && !offer.perUnit && price.kind === kind) {
    // A sealed pack from a flyer: whole packs, but a little short of the amount is close enough.
    const packBase = toBase(offer.input.quantity, offer.input.unit) / offer.multiBuy;
    return Math.max(1, Math.ceil(base / packBase - 0.15)) * onePackage;
  }
  const same = toKind(price, kind, offer.pack);
  return same ? (same.centsPerCanonical * base) / CANONICAL_BASE[kind] : null;
}

export interface TripItem {
  name: string;
  /** null: it's sold by weight and nobody has said how much */
  amount: Amount | null;
  offers: Offer[];
}

export interface Pick {
  name: string;
  amount: Amount;
  storeName: string;
  source: Offer["source"];
  cents: number;
}

export function cheapest(item: TripItem): Pick | null {
  let best: Pick | null = null;
  if (!item.amount) return null;
  for (const o of item.offers) {
    const cents = costOf(o, item.amount);
    if (cents === null || (best && best.cents <= cents)) continue;
    best = { name: item.name, amount: item.amount, storeName: o.storeName, source: o.source, cents: Math.round(cents) };
  }
  return best;
}

export interface TripEstimate {
  cents: number;
  picks: Pick[];
  unpriced: { name: string; why: "no price" | "no amount" }[];
  stores: number;
  /** the best single stop: most items, then lowest total */
  oneStore: { storeName: string; cents: number; items: number; splitCents: number } | null;
}

export function estimateTrip(items: TripItem[]): TripEstimate {
  const picks: Pick[] = [];
  const unpriced: TripEstimate["unpriced"] = [];
  const byStore = new Map<string, { cents: number; items: number; splitCents: number }>();
  for (const item of items) {
    const pick = cheapest(item);
    if (!pick) {
      unpriced.push({ name: item.name, why: item.offers.length > 0 && !item.amount ? "no amount" : "no price" });
      continue;
    }
    picks.push(pick);
    for (const storeName of new Set(item.offers.map((o) => o.storeName))) {
      const here = cheapest({ ...item, offers: item.offers.filter((o) => o.storeName === storeName) });
      if (!here) continue;
      const s = byStore.get(storeName) ?? { cents: 0, items: 0, splitCents: 0 };
      byStore.set(storeName, { cents: s.cents + here.cents, items: s.items + 1, splitCents: s.splitCents + pick.cents });
    }
  }
  const [top] = [...byStore].sort(([an, a], [bn, b]) => b.items - a.items || a.cents - b.cents || an.localeCompare(bn));
  const stores = new Set(picks.map((p) => p.storeName)).size;
  return {
    cents: picks.reduce((s, p) => s + p.cents, 0),
    picks,
    unpriced,
    stores,
    oneStore: top && stores > 1 ? { storeName: top[0], ...top[1] } : null,
  };
}

/** What was handed over for this item: the logged price times how much was bought. */
export function paidFor(input: PriceInput, bought: Amount | null): number | null {
  const kind = kindOf(input.unit);
  if (kind !== "count" && !statedPerUnit(input)) return input.priceCents; // a weighed pack: the price on the label
  if (!bought || kindOf(bought.unit) !== kind) return null;
  return Math.round((normalize(input).centsPerCanonical * toBase(bought.quantity, bought.unit)) / CANONICAL_BASE[kind]);
}

/** How much a logged price says was bought (a weighed pack says it itself). */
export function boughtAmount(input: PriceInput, bought: Amount | null): Amount | null {
  return kindOf(input.unit) !== "count" && !statedPerUnit(input) ? { quantity: input.quantity, unit: input.unit } : bought;
}

/** The projection for the amount really bought: 1.8 kg instead of the planned 1.5 is not "overpaying". */
export function expectedFor(expected: { cents: number; amount: Amount }, bought: Amount | null): number {
  const kind: Kind = kindOf(expected.amount.unit);
  if (!bought || kindOf(bought.unit) !== kind) return expected.cents;
  return Math.round((expected.cents * toBase(bought.quantity, bought.unit)) / toBase(expected.amount.quantity, expected.amount.unit));
}
