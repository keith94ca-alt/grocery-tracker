import "server-only";
import { isIsoDate, localDate } from "@/core/dates";
import { normalize, type PackSize, type PriceInput } from "@/core/prices";
import { isUnitCode, kindOf } from "@/core/units";
import { db } from "./db";
import { UserError } from "./errors";
import { findOrCreateProduct } from "./products";
import { findOrCreateStore } from "./stores";

export interface PriceArgs {
  productId?: number;
  productName?: string;
  storeName: string;
  input: PriceInput;
  isSale: boolean;
  paidOn: string;
  note?: string | null;
  /** Size of one item when the price is per item ("each"). Remembered per store. */
  packSize?: PackSize | null;
  /** For weighed prices: remember this amount as the usual pack size here. */
  rememberSize?: boolean;
  /** Tick this list row off when saving. */
  listItemId?: number | null;
}

function validate(args: PriceArgs) {
  const { input } = args;
  if (!Number.isInteger(input.priceCents) || input.priceCents <= 0) throw new UserError("Enter the price");
  if (!(input.quantity > 0) || !isUnitCode(input.unit)) throw new UserError("Enter how much was bought");
  if (!isIsoDate(args.paidOn)) throw new UserError("Pick a valid date");
  if (args.paidOn > localDate()) throw new UserError("That date is in the future");
  if (args.packSize && (!(args.packSize.quantity > 0) || !isUnitCode(args.packSize.unit) || kindOf(args.packSize.unit) === "count")) {
    throw new UserError("Pack size needs a weight or volume");
  }
}

async function resolve(args: PriceArgs, tx: Parameters<Parameters<typeof db.$transaction>[0]>[0]) {
  const product = args.productId
    ? await tx.product.findUnique({ where: { id: args.productId } })
    : await findOrCreateProduct(args.productName ?? "", tx, kindOf(args.input.unit));
  if (!product) throw new UserError("Item not found");
  const store = await findOrCreateStore(args.storeName, tx);
  return { product, store };
}

async function rememberPack(
  tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  productId: number,
  storeId: number,
  args: PriceArgs,
) {
  const size = args.input.unit === "each"
    ? args.packSize
    : args.rememberSize
      ? { quantity: args.input.quantity, unit: args.input.unit }
      : null;
  if (!size) return;
  await tx.packSize.upsert({
    where: { productId_storeId: { productId, storeId } },
    update: { quantity: size.quantity, unit: size.unit },
    create: { productId, storeId, quantity: size.quantity, unit: size.unit },
  });
}

export async function logPrice(args: PriceArgs) {
  validate(args);
  const norm = normalize(args.input);
  return db.$transaction(async (tx) => {
    const { product, store } = await resolve(args, tx);
    // A product's first price decides what it's compared per (kg, L or each).
    if ((await tx.pricePaid.count({ where: { productId: product.id } })) === 0 && product.kind !== norm.kind) {
      await tx.product.update({ where: { id: product.id }, data: { kind: norm.kind } });
    }
    const price = await tx.pricePaid.create({
      data: {
        productId: product.id,
        storeId: store.id,
        priceCents: args.input.priceCents,
        quantity: args.input.quantity,
        unit: args.input.unit,
        kind: norm.kind,
        centsPerCanonical: norm.centsPerCanonical,
        isSale: args.isSale,
        paidOn: args.paidOn,
        note: args.note?.trim() || null,
      },
    });
    await rememberPack(tx, product.id, store.id, args);
    if (args.listItemId) {
      await tx.listItem.updateMany({ where: { id: args.listItemId }, data: { checked: true, checkedAt: new Date() } });
    }
    return { price, productId: product.id };
  });
}

export async function updatePrice(id: number, args: PriceArgs) {
  validate(args);
  const norm = normalize(args.input);
  return db.$transaction(async (tx) => {
    const { product, store } = await resolve(args, tx);
    const price = await tx.pricePaid.update({
      where: { id },
      data: {
        productId: product.id,
        storeId: store.id,
        priceCents: args.input.priceCents,
        quantity: args.input.quantity,
        unit: args.input.unit,
        kind: norm.kind,
        centsPerCanonical: norm.centsPerCanonical,
        isSale: args.isSale,
        paidOn: args.paidOn,
        note: args.note?.trim() || null,
      },
    });
    await rememberPack(tx, product.id, store.id, args);
    return { price, productId: product.id };
  });
}

export async function deletePrice(id: number) {
  const price = await db.pricePaid.delete({ where: { id } });
  return { productId: price.productId };
}

export async function getPrice(id: number) {
  return db.pricePaid.findUnique({ where: { id }, include: { product: true, store: true } });
}

export async function deletePackSize(id: number) {
  await db.packSize.delete({ where: { id } });
}
