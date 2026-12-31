import "server-only";
import { localDate } from "@/core/dates";
import { toKind } from "@/core/prices";
import { type FlyerWeekPoint, type PricePoint, buyingRhythm, cheapestStore, priceTrend, saleRhythm } from "@/core/stats";
import type { FlyerHistory } from "./flyer-history";
import type { ProductPricing } from "./pricing";

export interface PaidPoint extends PricePoint {
  storeName: string;
  isSale: boolean;
  local: boolean;
}

/** What the item page's graph and the lines under it need. */
export function itemInsights(p: ProductPricing, history: FlyerHistory) {
  const today = localDate();
  const paid: PaidPoint[] = [];
  for (const h of p.history) {
    const v = toKind(h, p.kind, p.storePacks[h.storeId] ?? p.packSize);
    if (v) paid.push({ date: h.paidOn, unitCents: v.centsPerCanonical, storeName: h.storeName, isSale: h.isSale, local: h.local });
  }
  paid.sort((a, b) => a.date.localeCompare(b.date));
  const flyer: FlyerWeekPoint[] = (history.byProduct.get(p.productId) ?? []).map((w) => ({ date: w.weekStart, unitCents: w.price.centsPerCanonical, storeName: w.storeName }));
  const now = p.best ? toKind(p.best.price, p.kind, p.packSize) : null;
  if (now) flyer.push({ date: history.currentWeek, unitCents: now.centsPerCanonical, storeName: p.best!.storeName });
  flyer.sort((a, b) => a.date.localeCompare(b.date));

  const regular = paid.filter((x) => !x.isSale && x.local); // PaidPoint has storeName: trends stay per store
  const lowest = paid.length ? paid.reduce((a, b) => (b.unitCents < a.unitCents ? b : a)) : null;
  return {
    kind: p.kind,
    today,
    paid,
    flyer,
    usual: p.baseline ? p.baseline.centsPerCanonical : null,
    trend: priceTrend(regular),
    lowest,
    cheapest: cheapestStore(regular),
    rhythm: buyingRhythm(p.history.map((h) => h.paidOn), today),
    sales: saleRhythm(flyer, [history.currentWeek, ...history.weeks]),
  };
}

export type ItemInsights = ReturnType<typeof itemInsights>;
