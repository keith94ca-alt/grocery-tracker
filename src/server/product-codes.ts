import "server-only";
import { productCode } from "@/core/barcode";
import { db } from "./db";
import { UserError } from "./errors";
import { locked } from "./lock";
import { findOrCreateProduct } from "./products";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

/**
 * A product's own barcode, remembered once someone says what it is. Unlike
 * the in-store item numbers (label-codes.ts) these are the same at every store.
 */
export async function findByProductCode(code: string) {
  const row = await db.productCode.findUnique({ where: { code }, include: { product: { select: { id: true, name: true } } } });
  return row ? row.product : null;
}

/** Remember `code` for this item. A code already on another item moves: the latest answer wins. */
export async function rememberProductCode(tx: Tx, code: string, productId: number) {
  if (productCode(code) !== code) return;
  await tx.productCode.upsert({ where: { code }, update: { productId }, create: { code, productId } });
}

/** "This barcode is <name>": finds or creates the item, remembers the code, returns the item. */
export async function linkProductCode(code: string, name: string) {
  if (productCode(code) !== code) throw new UserError("That isn't a product barcode");
  return locked(() =>
    db.$transaction(async (tx) => {
      const product = await findOrCreateProduct(name, tx);
      await rememberProductCode(tx, code, product.id);
      return { productId: product.id, name: product.name };
    }),
  );
}

export async function forgetProductCode(code: string) {
  await db.productCode.deleteMany({ where: { code } });
}

export async function productCodesFor(productId: number) {
  return (await db.productCode.findMany({ where: { productId }, orderBy: { createdAt: "asc" } })).map((c) => c.code);
}
