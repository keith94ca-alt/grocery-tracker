import "server-only";
import { addMonths, localDate } from "@/core/dates";
import { storeKey } from "@/core/names";
import type { Amount } from "@/core/quantity";
import { type Offer, statedPerUnit } from "@/core/trip";
import { toKind } from "@/core/prices";
import { kindOf } from "@/core/units";
import { db } from "./db";
import type { PaidRow, ProductPricing } from "./pricing";
import type { AppSettings } from "./settings";

/** "$4.49/lb", "$5.88 ($12.96/kg)": the flyer price is per weight, not for a pack. */
const PER_WEIGHT = /\/\s*(kg|lbs?|100\s*g|100\s*ml)\b/i;

/** Everywhere this can be bought right now: this week's flyers, plus the regular price at each local store. */
export function offersFor(p: ProductPricing, settings: AppSettings): Offer[] {
  const local = p.history.filter((h) => h.local);
  const names = new Map(local.map((h) => [storeKey(h.storeName), h.storeName]));
  const offers: Offer[] = p.specials
    .filter((s) => !s.bulk)
    .map((s) => ({
      storeName: names.get(storeKey(s.storeName)) ?? s.storeName,
      source: "special",
      input: s.input,
      perUnit: s.input.unit !== "each" && PER_WEIGHT.test(s.priceText),
      multiBuy: s.multiBuy,
      pack: p.packSize,
    }));

  const paid = (h: PaidRow, source: Offer["source"]): Offer => ({
    storeName: h.storeName,
    source,
    input: h.input,
    // "1 L" is a carton, not a price per litre you can buy any amount at
    perUnit: statedPerUnit(h.input) && h.input.unit !== "L",
    multiBuy: 1,
    pack: p.storePacks[h.storeId] ?? p.packSize,
  });
  const since = addMonths(localDate(), -settings.verdict.windowMonths);
  const perUnitPrice = (h: PaidRow) => toKind(h, p.kind, p.storePacks[h.storeId] ?? p.packSize)?.centsPerCanonical ?? Infinity;
  const regular = local.filter((h) => !h.isSale);
  for (const storeId of new Set(regular.map((h) => h.storeId))) {
    const here = regular.filter((h) => h.storeId === storeId); // newest first
    const recent = here.filter((h) => h.paidOn >= since);
    offers.push(paid(recent.length ? recent.reduce((a, b) => (perUnitPrice(b) < perUnitPrice(a) ? b : a)) : here[0]!, "usual"));
  }
  if (offers.length === 0 && local[0]) offers.push(paid(local[0], "last"));
  return offers;
}

/** How much was bought last time, when that says something (a weighed pack does, "$7.39/kg" doesn't). */
export function suggestedAmount(p: ProductPricing): Amount | null {
  if (p.kind !== "mass") return null;
  const last = p.history.find((h) => kindOf(h.input.unit) === "mass" && !statedPerUnit(h.input));
  if (last) return { quantity: Number(last.input.quantity.toFixed(last.input.unit === "g" || last.input.unit === "oz" ? 0 : 1)) || last.input.quantity, unit: last.input.unit };
  const total = p.history.find((h) => h.kind === "mass" && h.tripCents);
  if (total) return { quantity: Number((total.tripCents! / total.centsPerCanonical).toFixed(1)) || 0.1, unit: "kg" };
  return p.packSize && kindOf(p.packSize.unit) === "mass" ? p.packSize : null;
}

export interface TripItemView {
  priceId: number;
  productId: number;
  name: string;
  storeName: string;
  cents: number;
  expectedCents: number | null;
  expectedStore: string | null;
}

export interface TripView {
  date: string;
  /** everything logged off the list that day */
  cents: number;
  items: TripItemView[];
  /** the items that had a projection: only those are compared */
  compared: { items: number; cents: number; expectedCents: number };
}

/** Past trips, newest first: everything logged off the list, by day. */
export async function getTrips(filter: { date?: string; limit?: number } = {}): Promise<TripView[]> {
  const days = filter.date
    ? [filter.date]
    : (await db.pricePaid.findMany({ where: { tripCents: { not: null } }, distinct: ["paidOn"], select: { paidOn: true }, orderBy: { paidOn: "desc" }, take: filter.limit ?? 20 })).map((d) => d.paidOn);
  const rows = await db.pricePaid.findMany({ where: { tripCents: { not: null }, paidOn: { in: days } }, include: { product: true, store: true }, orderBy: { id: "asc" } });
  return days
    .map((date) => {
      const items = rows
        .filter((r) => r.paidOn === date)
        .map((r) => ({ priceId: r.id, productId: r.productId, name: r.product.name, storeName: r.store.name, cents: r.tripCents!, expectedCents: r.expectedCents, expectedStore: r.expectedStore }))
        .sort((a, b) => b.cents - (b.expectedCents ?? b.cents) - (a.cents - (a.expectedCents ?? a.cents)));
      const both = items.filter((i) => i.expectedCents !== null);
      const sum = (l: typeof items, f: (i: TripItemView) => number) => l.reduce((s, i) => s + f(i), 0);
      return { date, cents: sum(items, (i) => i.cents), items, compared: { items: both.length, cents: sum(both, (i) => i.cents), expectedCents: sum(both, (i) => i.expectedCents!) } };
    })
    .filter((t) => t.items.length > 0);
}
