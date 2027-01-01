"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/core/action-result";
import { buildPriceInput, type EntryForm, type EntryMode, type PerUnit } from "@/core/price-entry";
import { productCode } from "@/core/barcode";
import { isAmount } from "@/core/quantity";
import { isUnitCode, kindOf } from "@/core/units";
import { attempt } from "@/server/action";
import { UserError } from "@/server/errors";
import { setFlyerSize, setMatchRule } from "@/server/flyers";
import { addToList, removeFromList, setChecked } from "@/server/list";
import { deletePackSize, deletePrice, logPrice, updatePrice } from "@/server/prices";
import { findByProductCode, forgetProductCode, linkProductCode } from "@/server/product-codes";
import { deleteProduct, mergeProducts, updateProduct } from "@/server/products";

const refreshAll = () => revalidatePath("/", "layout");

function id(v: unknown): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v <= 0) throw new UserError("Bad id");
  return v;
}
const text = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");

export async function addToListAction(name: string): Promise<ActionResult<{ alreadyThere: boolean }>> {
  return attempt(async () => {
    const r = await addToList(text(name));
    refreshAll();
    return { alreadyThere: r.alreadyThere };
  });
}

/** A ticked item without a price: "bought" takes it off the list, "not-bought" puts it back to buy. */
export async function skipListItemAction(listItemId: number, what: "bought" | "not-bought"): Promise<ActionResult> {
  return attempt(async () => {
    const row = id(listItemId);
    await (what === "not-bought" ? setChecked(row, false) : removeFromList(row)).catch((e) => {
      if (!(typeof e === "object" && e && "code" in e && e.code === "P2025")) throw e;
    });
    refreshAll();
    return undefined;
  });
}

export interface SavePriceArgs {
  editId: number | null;
  productName: string;
  storeName: string;
  form: EntryForm;
  isSale: boolean;
  paidOn: string;
  note: string;
  packSize: { quantity: number; unit: string } | null;
  rememberSize: boolean;
  listItemId: number | null;
  clientKey: string;
  bought: { quantity: number; unit: string } | null;
  labelCode?: string | null;
  productCode?: string | null;
}

const MODES: EntryMode[] = ["total", "per", "each", "multi"];
const PERS: PerUnit[] = ["kg", "lb", "100g", "L", "100mL"];

export async function savePriceAction(raw: SavePriceArgs): Promise<ActionResult<{ productId: number }>> {
  return attempt(async () => {
    const f = (raw?.form ?? {}) as Partial<EntryForm>;
    const form: EntryForm = {
      mode: MODES.includes(f.mode as EntryMode) ? (f.mode as EntryMode) : "total",
      price: text(f.price, 20),
      amount: text(f.amount, 20),
      amountUnit: typeof f.amountUnit === "string" && isUnitCode(f.amountUnit) ? f.amountUnit : undefined,
      perUnit: PERS.includes(f.perUnit as PerUnit) ? (f.perUnit as PerUnit) : undefined,
      count: text(f.count, 20),
    };
    const built = buildPriceInput(form);
    if (!built.ok) throw new UserError(built.error);
    const pack =
      raw.packSize && typeof raw.packSize.unit === "string" && isUnitCode(raw.packSize.unit) && kindOf(raw.packSize.unit) !== "count" && raw.packSize.quantity > 0
        ? { quantity: Number(raw.packSize.quantity), unit: raw.packSize.unit }
        : null;
    const args = {
      productName: text(raw.productName),
      storeName: text(raw.storeName),
      input: built.input,
      isSale: raw.isSale === true,
      paidOn: text(raw.paidOn, 10),
      note: text(raw.note, 500),
      packSize: pack,
      rememberSize: raw.rememberSize === true,
      listItemId: raw.listItemId ? id(raw.listItemId) : null,
      clientKey: text(raw.clientKey, 60) || null,
      bought: raw.bought && isAmount(raw.bought) ? raw.bought : null,
      labelCode: typeof raw.labelCode === "string" && /^\d{5}$/.test(raw.labelCode) ? raw.labelCode : null,
      productCode: typeof raw.productCode === "string" ? productCode(raw.productCode) : null,
    };
    const r = raw.editId ? await updatePrice(id(raw.editId), args) : await logPrice(args);
    refreshAll();
    return { productId: r.productId };
  });
}

export async function deletePriceAction(priceId: number): Promise<ActionResult<{ productId: number }>> {
  return attempt(async () => {
    const r = await deletePrice(id(priceId));
    refreshAll();
    return r;
  });
}

export async function updateProductAction(
  productId: number,
  fields: { name?: string; category?: string; kind?: string },
): Promise<ActionResult> {
  return attempt(async () => {
    await updateProduct(id(productId), {
      name: fields.name === undefined ? undefined : text(fields.name),
      category: fields.category === undefined ? undefined : text(fields.category, 40),
      kind: fields.kind === undefined ? undefined : text(fields.kind, 10),
    });
    refreshAll();
    return undefined;
  });
}

export async function mergeProductAction(fromId: number, intoId: number): Promise<ActionResult<{ intoId: number }>> {
  return attempt(async () => {
    await mergeProducts(id(fromId), id(intoId));
    refreshAll();
    return { intoId };
  });
}

export async function deleteProductAction(productId: number): Promise<ActionResult> {
  return attempt(async () => {
    await deleteProduct(id(productId));
    refreshAll();
    return undefined;
  });
}

export async function setMatchAction(productId: number, flyerKey: string, status: "rejected" | "confirmed" | null): Promise<ActionResult> {
  return attempt(async () => {
    if (status !== null && status !== "rejected" && status !== "confirmed") throw new UserError("Bad status");
    await setMatchRule(id(productId), text(flyerKey, 300), status);
    refreshAll();
    return undefined;
  });
}

export async function setFlyerSizeAction(
  flyerKey: string,
  storeName: string,
  size: { quantity: number; unit: string } | null,
): Promise<ActionResult> {
  return attempt(async () => {
    if (size && (!isUnitCode(size.unit) || kindOf(size.unit) === "count" || !(size.quantity > 0))) {
      throw new UserError("Enter the weight or volume");
    }
    await setFlyerSize(text(flyerKey, 300), text(storeName), size ? { quantity: Number(size.quantity), unit: size.unit } : null);
    refreshAll();
    return undefined;
  });
}

export async function deletePackSizeAction(packId: number): Promise<ActionResult> {
  return attempt(async () => {
    await deletePackSize(id(packId));
    refreshAll();
    return undefined;
  });
}

/** A scanned product barcode: the item it's remembered for, if any. */
export async function findBarcodeAction(raw: string, format?: string): Promise<ActionResult<{ code: string; product: { id: number; name: string } | null }>> {
  return attempt(async () => {
    const code = productCode(text(raw, 20), text(format, 10) || null);
    if (!code) throw new UserError("That isn't a product barcode");
    return { code, product: await findByProductCode(code) };
  });
}

/** "This barcode is …": remembered for that item (made if it's new). */
export async function linkBarcodeAction(code: string, name: string): Promise<ActionResult<{ productId: number; name: string }>> {
  return attempt(async () => {
    const r = await linkProductCode(text(code, 14), text(name));
    refreshAll();
    return r;
  });
}

export async function forgetBarcodeAction(code: string): Promise<ActionResult> {
  return attempt(async () => {
    await forgetProductCode(text(code, 14));
    refreshAll();
    return undefined;
  });
}
