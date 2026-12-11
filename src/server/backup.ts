import "server-only";
import { BACKUP_APP, BACKUP_VERSION, type Backup } from "@/core/backup";
import { toCsv } from "@/core/csv";
import { normalize } from "@/core/prices";
import { GRAMS_PER_LB, type UnitCode } from "@/core/units";
import { db } from "./db";

export async function exportBackup(): Promise<Backup> {
  const [stores, products, prices, packSizes, listItems, matchRules, flyerSizes, settings] = await Promise.all([
    db.store.findMany({ orderBy: { id: "asc" } }),
    db.product.findMany({ orderBy: { id: "asc" } }),
    db.pricePaid.findMany({ orderBy: { id: "asc" } }),
    db.packSize.findMany({ orderBy: { id: "asc" } }),
    db.listItem.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    db.matchRule.findMany({ orderBy: { id: "asc" } }),
    db.flyerSize.findMany({ orderBy: { id: "asc" } }),
    db.setting.findMany({ orderBy: { key: "asc" } }),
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
    })),
    packSizes: packSizes.map((p) => ({ productId: p.productId, storeId: p.storeId, quantity: p.quantity, unit: p.unit })),
    listItems: listItems.map((l) => ({ name: l.name, productId: l.productId, checked: l.checked, sortOrder: l.sortOrder, createdAt: l.createdAt.toISOString() })),
    matchRules: matchRules.map((m) => ({ productId: m.productId, flyerKey: m.flyerKey, status: m.status })),
    flyerSizes: flyerSizes.map((f) => ({ flyerKey: f.flyerKey, storeName: f.storeName, quantity: f.quantity, unit: f.unit })),
    settings: settings.map((s) => ({ key: s.key, value: s.value })),
  };
}

/** Replace all household data with the backup. Flyer caches are left alone. */
export async function restoreBackup(b: Backup) {
  await db.$transaction(async (tx) => {
    await tx.listItem.deleteMany();
    await tx.matchRule.deleteMany();
    await tx.packSize.deleteMany();
    await tx.pricePaid.deleteMany();
    await tx.product.deleteMany();
    await tx.store.deleteMany();
    await tx.flyerSize.deleteMany();
    await tx.setting.deleteMany();

    await tx.store.createMany({ data: b.stores });
    await tx.product.createMany({ data: b.products });
    await tx.pricePaid.createMany({
      data: b.prices.map((p) => {
        const n = normalize({ priceCents: p.priceCents, quantity: p.quantity, unit: p.unit as UnitCode });
        return { ...p, createdAt: new Date(p.createdAt), kind: n.kind, centsPerCanonical: n.centsPerCanonical };
      }),
    });
    await tx.packSize.createMany({ data: b.packSizes });
    await tx.listItem.createMany({ data: b.listItems.map((l) => ({ ...l, createdAt: new Date(l.createdAt), checkedAt: l.checked ? new Date() : null })) });
    await tx.matchRule.createMany({ data: b.matchRules });
    await tx.flyerSize.createMany({ data: b.flyerSizes });
    await tx.setting.createMany({ data: b.settings });
  });
  return { stores: b.stores.length, products: b.products.length, prices: b.prices.length, listItems: b.listItems.length };
}

/** Every price paid, one row each, in both metric and imperial. */
export async function pricesCsv(): Promise<string> {
  const prices = await db.pricePaid.findMany({ include: { product: true, store: true }, orderBy: [{ paidOn: "desc" }, { id: "desc" }] });
  const money = (cents: number) => (cents / 100).toFixed(2);
  const rows = prices.map((p) => [
    p.paidOn,
    p.product.name,
    p.product.category,
    p.store.name,
    p.store.local ? "local" : "out of town",
    p.isSale ? "sale" : "regular",
    money(p.priceCents),
    Number(p.quantity.toFixed(3)),
    p.unit,
    p.kind === "mass" ? money(p.centsPerCanonical) : "",
    p.kind === "mass" ? money((p.centsPerCanonical * GRAMS_PER_LB) / 1000) : "",
    p.kind === "volume" ? money(p.centsPerCanonical) : "",
    p.kind === "count" ? money(p.centsPerCanonical) : "",
    p.note ?? "",
  ]);
  return toCsv(
    ["Date", "Item", "Category", "Store", "Local/out of town", "Regular/sale", "Paid ($)", "Quantity", "Unit", "$/kg", "$/lb", "$/L", "$ each", "Note"],
    rows,
  );
}
