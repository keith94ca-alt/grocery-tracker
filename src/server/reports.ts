import "server-only";
import { addMonths, localDate } from "@/core/dates";
import { toKind } from "@/core/prices";
import {
  type PricePoint,
  type Purchase,
  basketChange,
  buyingRhythm,
  lastMonths,
  monthOf,
  plusDays,
  priceTrend,
  saleRhythm,
  spendBy,
  spendByMonth,
  spendOf,
  specialSavings,
} from "@/core/stats";
import { db } from "./db";
import { getFlyerHistory } from "./flyer-history";
import { priceProducts } from "./pricing";
import type { AppSettings } from "./settings";

/** The Reports page: the last 12 months of what was paid, plus this week's flyers. */
export async function getReport(settings: AppSettings) {
  const today = localDate();
  const since = addMonths(today, -12);
  const [pricing, trips, onList] = await Promise.all([
    priceProducts(null, settings),
    db.pricePaid.findMany({ where: { paidOn: { gte: since }, tripCents: { not: null }, expectedCents: { not: null } }, select: { tripCents: true, expectedCents: true, expectedStore: true } }),
    db.listItem.findMany({ where: { checked: false, productId: { not: null } }, select: { productId: true } }),
  ]);
  const products = [...pricing.values()];

  const all: Purchase[] = [];
  const regular = new Map<number, PricePoint[]>();
  for (const p of products) {
    for (const h of p.history) {
      const v = toKind(h, p.kind, p.storePacks[h.storeId] ?? p.packSize);
      all.push({
        productId: p.productId,
        name: p.name,
        category: p.category,
        storeName: h.storeName,
        paidOn: h.paidOn,
        isSale: h.isSale,
        local: h.local,
        spendCents: spendOf(h.input, h.tripCents),
        unitCents: v?.centsPerCanonical ?? null,
      });
      if (v && !h.isSale && h.local) regular.set(p.productId, [...(regular.get(p.productId) ?? []), { date: h.paidOn, unitCents: v.centsPerCanonical, storeName: h.storeName }]);
    }
  }
  const year = all.filter((p) => p.paidOn >= since && p.paidOn <= today);
  const months = spendByMonth(all, lastMonths(today, 12));
  const thisMonth = months[months.length - 1]!;
  const lastMonth = months[months.length - 2]!;
  const activeMonths = months.filter((m) => m.cents > 0);

  const itemSpend = spendBy(year, (p) => String(p.productId));
  const weight = new Map(itemSpend.map((s) => [Number(s.key), s.cents]));
  const basketItems = [...regular.entries()].map(([productId, points]) => ({ productId, regular: points, weight: weight.get(productId) ?? 0 }));
  const nameOf = new Map(products.map((p) => [p.productId, p.name]));

  const movers = [...regular.entries()]
    .map(([productId, points]) => ({ productId, name: nameOf.get(productId)!, trend: priceTrend(points.filter((x) => x.date >= since)) }))
    .filter((m): m is { productId: number; name: string; trend: NonNullable<typeof m.trend> } => m.trend !== null && Math.abs(m.trend.pct) >= 0.02)
    .sort((a, b) => b.trend.pct - a.trend.pct);

  // Where each thing you buy is cheapest this week: its best special, or the usual price.
  const cheapestAt = new Map<string, string[]>();
  for (const p of products) {
    if (!p.history.length) continue;
    const special = p.best ? toKind(p.best.price, p.kind, p.packSize) : null;
    const usual = p.baseline;
    const store = special && (!usual || special.centsPerCanonical < usual.centsPerCanonical) ? p.best!.storeName : usual?.storeName;
    if (store) cheapestAt.set(store, [...(cheapestAt.get(store) ?? []), p.name]);
  }

  // Due again, going by how often it's bought.
  const listed = new Set(onList.map((l) => l.productId));
  const due = products
    .map((p) => ({ productId: p.productId, name: p.name, onList: listed.has(p.productId), rhythm: buyingRhythm(p.history.map((h) => h.paidOn), today) }))
    .filter((d): d is typeof d & { rhythm: NonNullable<typeof d.rhythm> } => d.rhythm !== null && d.rhythm.due <= plusDays(today, 3))
    .sort((a, b) => a.rhythm.due.localeCompare(b.rhythm.due));

  // Stock-up timing for what you spend most on.
  const top = itemSpend.slice(0, 10).map((s) => Number(s.key));
  const flyers = top.length ? await getFlyerHistory(top, settings, 52) : null;
  const timing = flyers
    ? top
        .map((id) => {
          const p = pricing.get(id)!;
          const found = (flyers.byProduct.get(id) ?? []).map((w) => ({ date: w.weekStart, unitCents: w.price.centsPerCanonical, storeName: w.storeName }));
          const now = p.best ? toKind(p.best.price, p.kind, p.packSize) : null;
          if (now) found.push({ date: flyers.currentWeek, unitCents: now.centsPerCanonical, storeName: p.best!.storeName });
          return { productId: id, name: p.name, kind: p.kind, rhythm: saleRhythm(found, [flyers.currentWeek, ...flyers.weeks]) };
        })
        .filter((t) => t.rhythm && t.rhythm.onSpecial > 0)
    : [];

  const tripPaid = trips.reduce((s, t) => s + t.tripCents!, 0);
  const tripCheapest = trips.reduce((s, t) => s + t.expectedCents!, 0);
  return {
    today,
    months,
    thisMonth,
    lastMonth,
    monthlyAverage: activeMonths.length ? Math.round(activeMonths.reduce((s, m) => s + m.cents, 0) / activeMonths.length) : 0,
    yearCents: year.reduce((s, p) => s + (p.spendCents ?? 0), 0),
    counted: year.filter((p) => p.spendCents !== null).length,
    uncounted: year.filter((p) => p.spendCents === null).length,
    byStore: spendBy(year, (p) => p.storeName),
    byCategory: spendBy(year, (p) => p.category),
    topItems: itemSpend.slice(0, 8).map((s) => ({ ...s, productId: Number(s.key), name: nameOf.get(Number(s.key))! })),
    trips: { count: trips.length, paid: tripPaid, cheapest: tripCheapest },
    specials: specialSavings(year, (id) => pricing.get(id)?.baseline?.centsPerCanonical ?? null),
    inflation: ([3, 6, 12] as const).map((m) => ({ months: m, change: basketChange(basketItems, today, m) })),
    up: movers.filter((m) => m.trend.pct > 0).slice(0, 4),
    down: movers.filter((m) => m.trend.pct < 0).reverse().slice(0, 4),
    cheapestAt: [...cheapestAt.entries()].map(([store, names]) => ({ store, names })).sort((a, b) => b.names.length - a.names.length || a.store.localeCompare(b.store)),
    due,
    timing,
    firstMonth: all.length ? monthOf(all.reduce((a, b) => (b.paidOn < a.paidOn ? b : a)).paidOn) : null,
  };
}

export type Report = Awaited<ReturnType<typeof getReport>>;
