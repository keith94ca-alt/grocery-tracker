import "server-only";
import type { Backup } from "@/core/backup";
import { toCsv } from "@/core/csv";
import { normalize } from "@/core/prices";
import { GRAMS_PER_LB, type UnitCode } from "@/core/units";
import { saveAutoBackup } from "./auto-backup";
import { db } from "./db";
import { locked } from "./lock";

/** Replace all household data with the backup, after saving a copy of what's there. Flyer caches are left alone. */
export async function restoreBackup(b: Backup) {
  await saveAutoBackup();
  await locked(() => db.$transaction(async (tx) => {
    await tx.listItem.deleteMany();
    await tx.labelCode.deleteMany();
    await tx.productCode.deleteMany();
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
    await tx.labelCode.createMany({ data: b.labelCodes });
    await tx.productCode.createMany({ data: b.productCodes });
    await tx.setting.createMany({ data: b.settings });
  }));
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
