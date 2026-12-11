import "server-only";
import { isIsoDate, localDate } from "@/core/dates";
import { type EntryForm, type EntryMode, type PerUnit, formFromInput } from "@/core/price-entry";
import { findLogo } from "@/core/store-icons";
import { type UnitCode, isUnitCode } from "@/core/units";
import type { Baseline } from "@/core/verdict";
import { db } from "./db";
import { getStoreLogos } from "./flyers";
import { priceProducts } from "./pricing";
import type { AppSettings } from "./settings";
import { storesByRecentUse } from "./stores";

export interface LogProduct {
  id: number;
  name: string;
  baseline: Baseline | null;
  /** remembered pack size per store, keyed by lower-case store name */
  packs: Record<string, { quantity: number; unit: UnitCode }>;
}

export interface LogInitial {
  editId: number | null;
  productName: string;
  storeName: string;
  form: EntryForm;
  isSale: boolean;
  paidOn: string;
  note: string;
  listItemId: number | null;
  /** where the prefilled price came from, shown above the form */
  hint: string | null;
}

export interface ReceiptState {
  /** ticked items still to log, including this one */
  left: number;
}

export interface LogParams {
  product?: number;
  /** a new item's name (from a flyer search for something we've never bought) */
  name?: string;
  list?: number;
  edit?: number;
  /** step through everything ticked off ("Log all") */
  receipt?: boolean;
  /** carried from the previous receipt step */
  store?: string;
  date?: string;
  /** numbers handed over from Check a price */
  check?: Partial<EntryForm>;
}

const MODES: EntryMode[] = ["total", "per", "each", "multi"];
const PERS: PerUnit[] = ["kg", "lb", "100g", "L", "100mL"];

/** Only well-formed values from the URL make it into the form. */
export function cleanCheck(raw: Record<string, string | undefined>): Partial<EntryForm> | undefined {
  if (!raw.price || !/^\d{1,5}([.,]\d{1,2})?$/.test(raw.price)) return undefined;
  const mode = MODES.includes(raw.mode as EntryMode) ? (raw.mode as EntryMode) : undefined;
  if (!mode) return undefined;
  return {
    mode,
    price: raw.price,
    perUnit: PERS.includes(raw.per as PerUnit) ? (raw.per as PerUnit) : undefined,
    amount: raw.amount && /^\d{1,5}([.,]\d{1,3})?$/.test(raw.amount) ? raw.amount : undefined,
    amountUnit: raw.unit && isUnitCode(raw.unit) ? raw.unit : undefined,
    count: raw.count && /^\d{1,3}$/.test(raw.count) ? raw.count : undefined,
  };
}

export async function getLogContext(settings: AppSettings, params: LogParams) {
  const [pricing, storeRows, packs, logos] = await Promise.all([
    priceProducts(null, settings, { withFlyers: false }),
    storesByRecentUse(),
    db.packSize.findMany({ include: { store: true } }),
    getStoreLogos(),
  ]);
  const stores = storeRows.map((s) => ({ ...s, logo: findLogo(logos, s.name) }));
  const products: LogProduct[] = [...pricing.values()].map((p) => ({ id: p.productId, name: p.name, baseline: p.baseline, packs: {} }));
  const byId = new Map(products.map((p) => [p.id, p]));
  for (const pack of packs) {
    const p = byId.get(pack.productId);
    if (p) p.packs[pack.store.name.toLowerCase()] = { quantity: pack.quantity, unit: pack.unit as UnitCode };
  }
  const today = localDate();
  const carriedDate = params.date && isIsoDate(params.date) && params.date <= today ? params.date : today;
  const carriedStore = params.store ? stores.find((s) => s.name.toLowerCase() === params.store!.trim().toLowerCase())?.name : undefined;

  let initial: LogInitial = {
    editId: null,
    productName: "",
    storeName: carriedStore ?? stores.find((s) => s.local)?.name ?? "",
    form: { mode: "total", price: "", amountUnit: "kg", perUnit: "kg" },
    isSale: false,
    paidOn: carriedDate,
    note: "",
    listItemId: null,
    hint: null,
  };

  let receipt: ReceiptState | null = null;
  let listItem = params.list ? await db.listItem.findUnique({ where: { id: params.list } }) : null;
  if (params.receipt && !params.edit) {
    const [next, left] = await Promise.all([
      db.listItem.findFirst({ where: { checked: true }, orderBy: [{ checkedAt: "asc" }, { id: "asc" }] }),
      db.listItem.count({ where: { checked: true } }),
    ]);
    receipt = { left };
    if (!next) return { products, stores, initial, receipt, done: true as const };
    listItem = next;
  }

  if (params.edit) {
    const price = await db.pricePaid.findUnique({ where: { id: params.edit }, include: { product: true, store: true } });
    if (price) {
      initial = {
        editId: price.id,
        productName: price.product.name,
        storeName: price.store.name,
        form: { amountUnit: "kg", perUnit: "kg", ...formFromInput({ priceCents: price.priceCents, quantity: price.quantity, unit: price.unit as UnitCode }) },
        isSale: price.isSale,
        paidOn: price.paidOn,
        note: price.note ?? "",
        listItemId: null,
        hint: null,
      };
    }
    return { products, stores, initial, receipt, done: false as const };
  }

  if (params.product) initial.productName = byId.get(params.product)?.name ?? "";
  if (!initial.productName && params.name) {
    const typed = params.name.trim().replace(/\s+/g, " ").slice(0, 80);
    initial.productName = products.find((p) => p.name.toLowerCase() === typed.toLowerCase())?.name ?? typed;
  }
  if (listItem) {
    initial.listItemId = listItem.id;
    if (!initial.productName) initial.productName = listItem.name;
  }
  const productId = params.product ?? listItem?.productId ?? null;

  // Start from how this item was last paid for (Costco: same mode, same store).
  const last = initial.productName
    ? await db.pricePaid.findFirst({
        where: { product: { name: initial.productName } },
        include: { store: true },
        orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }],
      })
    : null;
  if (last) {
    const f = formFromInput({ priceCents: last.priceCents, quantity: last.quantity, unit: last.unit as UnitCode });
    initial.form = { ...initial.form, mode: f.mode, perUnit: f.perUnit ?? initial.form.perUnit, amountUnit: f.amountUnit ?? initial.form.amountUnit };
    if (!carriedStore && last.store.local) initial.storeName = last.store.name;
  }

  if (params.check) {
    initial.form = { ...initial.form, ...Object.fromEntries(Object.entries(params.check).filter(([, v]) => v !== undefined)) };
  } else if (listItem && productId) {
    // Bought off the list: most likely at this week's good special, at that price.
    const special = (await priceProducts([productId], settings)).get(productId)?.best;
    if (special && special.judgement.verdict === "good") {
      initial.storeName = stores.find((s) => s.name.toLowerCase() === special.storeName.toLowerCase())?.name ?? special.storeName;
      initial.form = { ...initial.form, ...formFromInput(special.input) };
      initial.isSale = true;
      initial.hint = `Filled in from this week's ${special.storeName} flyer (${special.priceText}). Change it if you paid something else or bought it elsewhere.`;
    }
  }
  return { products, stores, initial, receipt, done: false as const };
}
