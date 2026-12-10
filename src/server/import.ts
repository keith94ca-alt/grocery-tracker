import "server-only";
import { convertV1, type ImportReport } from "@/core/import-v1";
import { db } from "./db";
import { readV1 } from "./v1-source";

export class ImportBlockedError extends Error {}

export async function v2HasData(): Promise<boolean> {
  const [products, prices, list] = await Promise.all([db.product.count(), db.pricePaid.count(), db.listItem.count()]);
  return products + prices + list > 0;
}

/**
 * Copy v1 data into v2. Refuses if v2 already has data unless `replace` is set,
 * in which case v2's stores, products, prices, pack sizes and list are wiped
 * first (settings are kept). The v1 database is only read.
 */
export async function importFromV1({ replace }: { replace: boolean }): Promise<ImportReport & { source: string }> {
  const v1 = await readV1();
  const converted = convertV1(v1);

  await db.$transaction(async (tx) => {
    const existing = (await tx.product.count()) + (await tx.pricePaid.count()) + (await tx.listItem.count());
    if (existing > 0 && !replace) {
      throw new ImportBlockedError("v2 already has data. Import again with replace to overwrite it.");
    }
    if (replace) {
      await tx.listItem.deleteMany();
      await tx.pricePaid.deleteMany();
      await tx.packSize.deleteMany();
      await tx.product.deleteMany();
      await tx.store.deleteMany();
    }

    await tx.store.createMany({ data: converted.stores.map((s) => ({ name: s.name })) });
    const storeIdByName = new Map((await tx.store.findMany()).map((s) => [s.name, s.id]));
    const storeIdByKey = new Map(converted.stores.map((s) => [s.key, storeIdByName.get(s.name)!]));

    // Product names are unique; v1 names that only differed by surrounding
    // spaces collapse into one product.
    const seen = new Set<string>();
    const uniqueProducts = converted.products.filter((p) => !seen.has(p.name) && seen.add(p.name));
    await tx.product.createMany({
      data: uniqueProducts.map((p) => ({ name: p.name, category: p.category, kind: p.kind })),
    });
    const productIdByName = new Map((await tx.product.findMany()).map((p) => [p.name, p.id]));
    const productIdByV1 = new Map(converted.products.map((p) => [p.v1Id, productIdByName.get(p.name)!]));

    await tx.pricePaid.createMany({
      data: converted.prices.map((p) => ({
        productId: productIdByV1.get(p.productV1Id)!,
        storeId: storeIdByKey.get(p.storeKey)!,
        priceCents: p.priceCents,
        quantity: p.quantity,
        unit: p.unit,
        kind: p.kind,
        centsPerCanonical: p.centsPerCanonical,
        isSale: p.isSale,
        paidOn: p.paidOn,
        note: p.note,
      })),
    });

    await tx.listItem.createMany({
      data: converted.list.map((l) => ({
        name: l.name,
        productId: l.productV1Id !== null ? (productIdByV1.get(l.productV1Id) ?? null) : null,
        checked: l.checked,
        sortOrder: l.sortOrder,
      })),
    });
  });

  return { ...converted.report, source: v1.source };
}
