import "server-only";
import { storeKey } from "@/core/names";
import { db } from "./db";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

/**
 * In-store barcodes carry the store's item number ("55501" = Costco bone-in
 * chicken thighs), the same on every pack. Once a price is saved from a scan,
 * the next scan fills the item (and store) in.
 */
export async function knownLabelCode(code: string, storeName: string) {
  const rows = await db.labelCode.findMany({ where: { code }, include: { product: true, store: true } });
  const here = storeName.trim() ? rows.filter((r) => storeKey(r.store.name) === storeKey(storeName)) : rows;
  // Item numbers are per store: with no store picked, only trust a number one store uses.
  const hit = here.length === 1 ? here[0]! : null;
  return hit ? { productName: hit.product.name, storeName: hit.store.name } : null;
}

export async function rememberLabelCode(tx: Tx, code: string, storeId: number, productId: number) {
  if (!/^\d{5}$/.test(code)) return;
  await tx.labelCode.upsert({ where: { storeId_code: { storeId, code } }, update: { productId }, create: { storeId, code, productId } });
}
