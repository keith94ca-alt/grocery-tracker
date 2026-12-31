import "server-only";
import { db } from "./db";
import { getFlyerHistory, noteFor, recentOnly } from "./flyer-history";
import { itemInsights } from "./insights";
import { type ProductPricing, priceProducts } from "./pricing";
import type { AppSettings } from "./settings";

export type { PaidRow, ProductPricing, SpecialView } from "./pricing";

export async function getProductSummaries(settings: AppSettings): Promise<ProductPricing[]> {
  return [...(await priceProducts(null, settings)).values()];
}

export async function getProductDetail(id: number, settings: AppSettings) {
  const pricing = (await priceProducts([id], settings)).get(id);
  if (!pricing) return null;
  const [packSizes, onList, others, rejected, history] = await Promise.all([
    db.packSize.findMany({ where: { productId: id }, include: { store: true }, orderBy: { updatedAt: "desc" } }),
    db.listItem.findFirst({ where: { productId: id, checked: false } }),
    db.product.findMany({ where: { id: { not: id } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.matchRule.findMany({ where: { productId: id, status: "rejected" }, orderBy: { createdAt: "desc" } }),
    getFlyerHistory([id], settings, 52),
  ]);
  const recent = recentOnly(history);
  return {
    ...pricing,
    packSizes: packSizes.map((p) => ({ id: p.id, storeName: p.store.name, quantity: p.quantity, unit: p.unit })),
    onList: onList !== null,
    otherProducts: others,
    rejected: rejected.map((r) => r.flyerKey),
    flyerHistory: recent.byProduct.get(id) ?? [],
    historyNote: noteFor(recent, id, pricing.kind, pricing.packSize, pricing.best),
    insights: itemInsights(pricing, history),
  };
}

export async function getStores() {
  const stores = await db.store.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { prices: true } } } });
  return stores.map((s) => ({ id: s.id, name: s.name, local: s.local, prices: s._count.prices }));
}

export async function getCounts() {
  const [products, prices, stores, listItems] = await Promise.all([
    db.product.count(),
    db.pricePaid.count(),
    db.store.count(),
    db.listItem.count(),
  ]);
  return { products, prices, stores, listItems };
}
