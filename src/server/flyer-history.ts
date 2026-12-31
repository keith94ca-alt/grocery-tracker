import "server-only";
import { type HistoryNote, type PastBest, historyNote } from "@/core/flyer-history";
import { isBulkPack } from "@/core/flyer";
import { includedFlyerStores } from "@/core/flyer-stores";
import { matchesProduct } from "@/core/match";
import { type NormalizedPrice, type PackSize, toKind } from "@/core/prices";
import { type Kind, isUnitCode } from "@/core/units";
import { db } from "./db";
import { currentWeek } from "./flyers";
import { flyerPrice, sizeOverride } from "./pricing";
import type { AppSettings } from "./settings";

/** How far back "lowest in N weeks" looks. */
export const HISTORY_WEEKS = 12;

export interface WeekBest extends PastBest {
  priceText: string;
  name: string;
  storeLogo: string | null;
}

export interface FlyerHistory {
  currentWeek: string;
  /** every earlier week the app read flyers, newest first (a week without the item = not on special) */
  weeks: string[];
  /** best flyer price per earlier week, newest first, in each product's own unit */
  byProduct: Map<number, WeekBest[]>;
}

function minusDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** The best flyer price for each product in each of the last `weeksBack` weeks (not this one). */
export async function getFlyerHistory(productIds: number[] | null, settings: AppSettings, weeksBack = HISTORY_WEEKS): Promise<FlyerHistory> {
  const week = await currentWeek(settings.postalCode);
  const byProductId = productIds ? { productId: { in: productIds } } : {};
  const [products, packs, rules, sizes, weeks] = await Promise.all([
    db.product.findMany({ where: productIds ? { id: { in: productIds } } : {}, select: { id: true, name: true, kind: true } }),
    db.packSize.findMany({ where: byProductId, orderBy: { updatedAt: "desc" } }),
    db.matchRule.findMany({ where: byProductId }),
    db.flyerSize.findMany(),
    db.flyerWeek.findMany({
      where: { postalCode: week.postalCode, weekStart: { lt: week.weekStart, gte: minusDays(week.weekStart, 7 * weeksBack) } },
      include: { items: true },
      orderBy: { weekStart: "desc" },
    }),
  ]);
  const packOf = new Map<number, PackSize>();
  for (const p of packs) if (!packOf.has(p.productId) && isUnitCode(p.unit)) packOf.set(p.productId, { quantity: p.quantity, unit: p.unit });
  const ruleOf = new Map(rules.map((r) => [`${r.productId}|${r.flyerKey}`, r.status]));
  const sizeOf = new Map(sizes.map((s) => [`${s.flyerKey}|${s.storeName}`, s]));

  const byProduct = new Map<number, WeekBest[]>();
  for (const w of weeks) {
    const included = includedFlyerStores([...new Set(w.items.map((i) => i.storeName))], settings.flyerStores);
    const items = w.items.filter(
      (i) => included.has(i.storeName) && isUnitCode(i.unit) && !isBulkPack({ priceCents: i.priceCents, quantity: i.quantity, unit: i.unit }, i.multiBuy),
    );
    for (const p of products) {
      let best: WeekBest | null = null;
      for (const item of items) {
        const rule = ruleOf.get(`${p.id}|${item.flyerKey}`);
        if (rule === "rejected" || (rule !== "confirmed" && !matchesProduct(item.name, p.name))) continue;
        const price = toKind(flyerPrice(item, sizeOverride(sizeOf.get(`${item.flyerKey}|${item.storeName}`))), p.kind as Kind, packOf.get(p.id));
        if (!price || (best && best.price.centsPerCanonical <= price.centsPerCanonical)) continue;
        best = { weekStart: w.weekStart, storeName: item.storeName, price, priceText: item.priceText, name: item.name, storeLogo: item.merchantLogo };
      }
      if (best) byProduct.set(p.id, [...(byProduct.get(p.id) ?? []), best]);
    }
  }
  return { currentWeek: week.weekStart, weeks: weeks.map((w) => w.weekStart), byProduct };
}

/** Only the last HISTORY_WEEKS weeks, so "lowest in N weeks" means the same on every page. */
export function recentOnly(h: FlyerHistory): FlyerHistory {
  const from = minusDays(h.currentWeek, 7 * HISTORY_WEEKS);
  const byProduct = new Map([...h.byProduct].map(([id, l]) => [id, l.filter((w) => w.weekStart >= from)]));
  return { ...h, weeks: h.weeks.filter((w) => w >= from), byProduct };
}

/** "Lowest in N weeks" / "was lower" for a product's best special this week. */
export function noteFor(
  history: FlyerHistory,
  productId: number,
  kind: Kind,
  packSize: PackSize | null,
  special: { price: NormalizedPrice } | null,
): HistoryNote {
  if (!special) return null;
  return historyNote(toKind(special.price, kind, packSize), history.byProduct.get(productId) ?? [], history.currentWeek);
}
