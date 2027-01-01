import "server-only";
import { BACKUP_APP, BACKUP_VERSION, type Backup } from "@/core/backup";
import { db } from "./db";

export async function exportBackup(): Promise<Backup> {
  const [stores, products, prices, packSizes, listItems, matchRules, flyerSizes, settings, labelCodes, productCodes] = await Promise.all([
    db.store.findMany({ orderBy: { id: "asc" } }),
    db.product.findMany({ orderBy: { id: "asc" } }),
    db.pricePaid.findMany({ orderBy: { id: "asc" } }),
    db.packSize.findMany({ orderBy: { id: "asc" } }),
    db.listItem.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    db.matchRule.findMany({ orderBy: { id: "asc" } }),
    db.flyerSize.findMany({ orderBy: { id: "asc" } }),
    db.setting.findMany({ orderBy: { key: "asc" } }),
    db.labelCode.findMany({ orderBy: { id: "asc" } }),
    db.productCode.findMany({ orderBy: { id: "asc" } }),
  ]);
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    stores: stores.map((s) => ({ id: s.id, name: s.name, local: s.local })),
    products: products.map((p) => ({ id: p.id, name: p.name, category: p.category, kind: p.kind })),
    prices: prices.map((p) => ({
      id: p.id,
      productId: p.productId,
      storeId: p.storeId,
      priceCents: p.priceCents,
      quantity: p.quantity,
      unit: p.unit,
      isSale: p.isSale,
      paidOn: p.paidOn,
      note: p.note,
      createdAt: p.createdAt.toISOString(),
      tripCents: p.tripCents,
      expectedCents: p.expectedCents,
      expectedStore: p.expectedStore,
    })),
    packSizes: packSizes.map((p) => ({ productId: p.productId, storeId: p.storeId, quantity: p.quantity, unit: p.unit })),
    listItems: listItems.map((l) => ({ name: l.name, productId: l.productId, checked: l.checked, sortOrder: l.sortOrder, createdAt: l.createdAt.toISOString(), quantity: l.quantity, unit: l.unit, expectedCents: l.expectedCents, expectedStore: l.expectedStore, expectedQuantity: l.expectedQuantity, expectedUnit: l.expectedUnit })),
    matchRules: matchRules.map((m) => ({ productId: m.productId, flyerKey: m.flyerKey, status: m.status })),
    flyerSizes: flyerSizes.map((f) => ({ flyerKey: f.flyerKey, storeName: f.storeName, quantity: f.quantity, unit: f.unit })),
    labelCodes: labelCodes.map((c) => ({ storeId: c.storeId, code: c.code, productId: c.productId })),
    productCodes: productCodes.map((c) => ({ code: c.code, productId: c.productId })),
    settings: settings.map((s) => ({ key: s.key, value: s.value })),
  };
}
