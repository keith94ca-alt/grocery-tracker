import "server-only";
import { convertV1, type ImportReport } from "@/core/import-v1";
import { cleanName, nameKey } from "@/core/names";
import { saveAutoBackup } from "./auto-backup";
import { db } from "./db";
import { locked } from "./lock";
import { findOrCreateProduct } from "./products";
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

  if (replace && (await v2HasData())) await saveAutoBackup();
  await locked(() => db.$transaction(async (tx) => {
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

    // v1 names that only differed by case, accents or spaces become one product.
    const seen = new Set<string>();
    const uniqueProducts = converted.products.filter((p) => !seen.has(nameKey(p.name)) && seen.add(nameKey(p.name)));
    await tx.product.createMany({
      data: uniqueProducts.map((p) => ({ name: cleanName(p.name), category: p.category, kind: p.kind })),
    });
    const productIdByName = new Map((await tx.product.findMany()).map((p) => [nameKey(p.name), p.id]));
    const productIdByV1 = new Map(converted.products.map((p) => [p.v1Id, productIdByName.get(nameKey(p.name))!]));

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

    // v1 allowed free-text list entries; in v2 every list item is an item, so
    // its flyer specials and prices can be shown.
    let created = 0;
    for (const l of converted.list) {
      let productId = l.productV1Id !== null ? (productIdByV1.get(l.productV1Id) ?? null) : null;
      if (productId === null) {
        const before = await tx.product.count();
        productId = (await findOrCreateProduct(l.name, tx)).id;
        if ((await tx.product.count()) > before) created++;
      }
      await tx.listItem.create({ data: { name: l.name, productId, checked: l.checked, sortOrder: l.sortOrder } });
    }
    if (created > 0) {
      converted.report.products += created;
      converted.report.notes.push(`${created} list entr${created === 1 ? "y" : "ies"} had no item in v1 and became new items.`);
    }
  }));

  return { ...converted.report, source: v1.source };
}
