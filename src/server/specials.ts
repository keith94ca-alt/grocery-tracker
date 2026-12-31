import "server-only";
import { db } from "./db";
import { flyerStatus, maybeRefreshFlyers } from "./flyers";
import { getFlyerHistory, noteFor } from "./flyer-history";
import { type SpecialView, priceProducts } from "./pricing";
import type { AppSettings } from "./settings";
import type { HistoryNote } from "@/core/flyer-history";
import { logoKey } from "@/core/store-icons";
import type { Baseline } from "@/core/verdict";

export interface SpecialsRow {
  productId: number;
  name: string;
  best: SpecialView;
  others: number;
  onList: boolean;
  baseline: Baseline | null;
  /** this week's best vs earlier weeks' flyers */
  history: HistoryNote;
}

const VERDICT_ORDER = { good: 0, same: 1, skip: 2, unknown: 3, new: 4 } as const;

/** This week's specials on things the household buys, best deals first. */
export async function getSpecialsView(settings: AppSettings) {
  maybeRefreshFlyers();
  const [pricing, list, status, history] = await Promise.all([
    priceProducts(null, settings),
    db.listItem.findMany({ where: { checked: false }, select: { productId: true } }),
    flyerStatus(),
    getFlyerHistory(null, settings),
  ]);
  const onList = new Set(list.map((l) => l.productId));
  const rows: SpecialsRow[] = [];
  for (const p of pricing.values()) {
    if (!p.best) continue;
    rows.push({
      productId: p.productId,
      name: p.name,
      best: p.best,
      others: p.specials.length - 1,
      onList: onList.has(p.productId),
      baseline: p.baseline,
      history: noteFor(history, p.productId, p.kind, p.packSize, p.best),
    });
  }
  rows.sort(
    (a, b) =>
      VERDICT_ORDER[a.best.judgement.verdict] - VERDICT_ORDER[b.best.judgement.verdict] ||
      (a.best.judgement.delta ?? 0) - (b.best.judgement.delta ?? 0) ||
      a.name.localeCompare(b.name),
  );
  return {
    good: rows.filter((r) => r.best.judgement.verdict === "good"),
    other: rows.filter((r) => r.best.judgement.verdict !== "good"),
    status,
  };
}

/** The things the household buys that are in one store's flyer this week (that store's price, not the best anywhere). */
export async function getStoreSpecials(storeName: string, settings: AppSettings): Promise<SpecialsRow[]> {
  const [pricing, list, history] = await Promise.all([
    priceProducts(null, settings),
    db.listItem.findMany({ where: { checked: false }, select: { productId: true } }),
    getFlyerHistory(null, settings),
  ]);
  const onList = new Set(list.map((l) => l.productId));
  const key = logoKey(storeName);
  const rows: SpecialsRow[] = [];
  for (const p of pricing.values()) {
    const here = p.specials.filter((s) => logoKey(s.storeName) === key && !s.bulk);
    const best = here[0];
    if (!best) continue;
    rows.push({
      productId: p.productId,
      name: p.name,
      best,
      others: here.length - 1,
      onList: onList.has(p.productId),
      baseline: p.baseline,
      history: noteFor(history, p.productId, p.kind, p.packSize, best),
    });
  }
  return rows.sort(
    (a, b) =>
      VERDICT_ORDER[a.best.judgement.verdict] - VERDICT_ORDER[b.best.judgement.verdict] ||
      (a.best.judgement.delta ?? 0) - (b.best.judgement.delta ?? 0) ||
      a.name.localeCompare(b.name),
  );
}
