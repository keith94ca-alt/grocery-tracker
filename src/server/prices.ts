import "server-only";
import { isIsoDate, localDate } from "@/core/dates";
import { normalize, type PackSize, type PriceInput } from "@/core/prices";
import { type Amount, isAmount } from "@/core/quantity";
import { boughtAmount, expectedFor, paidFor, statedPerUnit } from "@/core/trip";
import { isUnitCode, kindOf } from "@/core/units";
import { MAX_PRICE_CENTS } from "@/core/price-entry";
import { db } from "./db";
import { UserError } from "./errors";
import { rememberLabelCode } from "./label-codes";
import { rememberProductCode } from "./product-codes";
import { locked } from "./lock";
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
  /** The list row this was bought for: it comes off the list once its price is logged. */
  listItemId?: number | null;
  /** One per log form: saving again with the same key corrects that price instead of adding another. */
  clientKey?: string | null;
  /** How much was bought, for the trip total (a weighed pack says it itself). */
  bought?: Amount | null;
  /** item number from a scanned in-store barcode: remembered for this item at this store */
  labelCode?: string | null;
  /** a product's own scanned barcode (normalised): remembered for this item */
  productCode?: string | null;
}

function validate(args: PriceArgs) {
  const { input } = args;
  if (!Number.isInteger(input.priceCents) || input.priceCents <= 0) throw new UserError("Enter the price");
  if (input.priceCents > MAX_PRICE_CENTS) throw new UserError("That price looks too high. Check it.");
  if (!(input.quantity > 0) || !isUnitCode(input.unit)) throw new UserError("Enter how much was bought");
  if (!isIsoDate(args.paidOn)) throw new UserError("Pick a valid date");
  if (args.paidOn < "2000-01-01") throw new UserError("Check the year of that date");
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

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

/** An item's only price decides what it's compared per (kg, L or each), also when that price is corrected. */
async function kindFromOnlyPrice(tx: Tx, productId: number, kind: string) {
  if ((await tx.pricePaid.count({ where: { productId } })) === 1) await tx.product.update({ where: { id: productId }, data: { kind } });
}

function priceData(args: PriceArgs, productId: number, storeId: number) {
  const norm = normalize(args.input);
  return {
    productId,
    storeId,
    priceCents: args.input.priceCents,
    quantity: args.input.quantity,
    unit: args.input.unit,
    kind: norm.kind,
    centsPerCanonical: norm.centsPerCanonical,
    isSale: args.isSale,
    paidOn: args.paidOn,
    note: args.note?.trim() || null,
  };
}

/** Logged off the list: what it cost on this trip, and what the cheapest place would have charged for the same amount. */
async function tripData(tx: Tx, args: PriceArgs) {
  if (!args.listItemId) return {};
  const bought = args.bought && isAmount(args.bought) ? args.bought : null;
  const tripCents = paidFor(args.input, bought);
  const row = await tx.listItem.findUnique({ where: { id: args.listItemId } });
  // Saved before and only the reply was lost: the row is gone, the projection is already on the price.
  if (!row) return { tripCents };
  const amount = { quantity: row.expectedQuantity, unit: row.expectedUnit };
  if (tripCents === null || row.expectedCents === null || !isAmount(amount)) return { tripCents };
  return { tripCents, expectedCents: expectedFor({ cents: row.expectedCents, amount }, boughtAmount(args.input, bought)), expectedStore: row.expectedStore };
}

/** Fixing a price fixes the trip it was part of: same amount bought, unless the new price says otherwise. */
function correctedTrip(old: { tripCents: number | null; expectedCents: number | null; quantity: number; unit: string; kind: string; centsPerCanonical: number }, input: PriceInput) {
  if (old.tripCents === null) return {};
  const now = normalize(input);
  if (now.kind !== old.kind) return { tripCents: null, expectedCents: null, expectedStore: null };
  const before = old.tripCents / old.centsPerCanonical;
  const weighed = now.kind !== "count" && !statedPerUnit(input);
  const after = weighed ? input.priceCents / now.centsPerCanonical : before;
  return {
    tripCents: weighed ? input.priceCents : Math.round(now.centsPerCanonical * before),
    expectedCents: old.expectedCents === null ? null : Math.round((old.expectedCents * after) / before),
  };
}

export async function logPrice(args: PriceArgs) {
  validate(args);
  return locked(() =>
    db.$transaction(async (tx) => {
      const { product, store } = await resolve(args, tx);
      const data = { ...priceData(args, product.id, store.id), ...(await tripData(tx, args)) };
      const price = args.clientKey
        ? await tx.pricePaid.upsert({ where: { clientKey: args.clientKey }, update: data, create: { ...data, clientKey: args.clientKey } })
        : await tx.pricePaid.create({ data });
      await kindFromOnlyPrice(tx, product.id, data.kind);
      await rememberPack(tx, product.id, store.id, args);
      if (args.labelCode) await rememberLabelCode(tx, args.labelCode, store.id, product.id);
      if (args.productCode) await rememberProductCode(tx, args.productCode, product.id);
      if (args.listItemId) await tx.listItem.deleteMany({ where: { id: args.listItemId } });
      return { price, productId: product.id };
    }),
  );
}

export async function updatePrice(id: number, args: PriceArgs) {
  validate(args);
  return locked(() =>
    db.$transaction(async (tx) => {
      const { product, store } = await resolve(args, tx);
      const old = await tx.pricePaid.findUniqueOrThrow({ where: { id } });
      const data = { ...priceData(args, product.id, store.id), ...correctedTrip(old, args.input) };
      const price = await tx.pricePaid.update({ where: { id }, data });
      await kindFromOnlyPrice(tx, product.id, data.kind);
      await rememberPack(tx, product.id, store.id, args);
      return { price, productId: product.id };
    }),
  );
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
