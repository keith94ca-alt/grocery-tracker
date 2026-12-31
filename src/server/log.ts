import "server-only";
import { isIsoDate, localDate } from "@/core/dates";
import { findByName, storeKey } from "@/core/names";
import { type EntryForm, type EntryMode, MAX_PRICE_CENTS, type PerUnit, formFromInput, parseAmount, parseMoney } from "@/core/price-entry";
import { findLogo } from "@/core/store-icons";
import { type Amount, isAmount } from "@/core/quantity";
import { type UnitCode, isUnitCode, kindOf } from "@/core/units";
import type { Baseline } from "@/core/verdict";
import { db } from "./db";
import { getStoreLogos } from "./flyers";
import { type SpecialView, priceProducts } from "./pricing";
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
  /** size of one item, when it came from Check a price */
  size: { amount: string; unit: UnitCode } | null;
  /** this week's good special at a different store than the receipt being logged */
  offer: { storeName: string; priceText: string; validTo: string | null; form: EntryForm } | null;
  /** logging off the list: how much was planned, and the cheapest it could have cost */
  trip: { amount: Amount | null; expected: { cents: number; storeName: string; amount: Amount } | null } | null;
  /** asked to edit a price that's gone */
  missing: boolean;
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
  size?: LogInitial["size"];
}

const MODES: EntryMode[] = ["total", "per", "each", "multi"];
const PERS: PerUnit[] = ["kg", "lb", "100g", "L", "100mL"];

/** Only values the form itself would accept make it from the URL into the form. */
export function cleanCheck(raw: Record<string, string | undefined>): Partial<EntryForm> | undefined {
  const cents = parseMoney(raw.price?.slice(0, 20) ?? "");
  if (cents === null || cents > MAX_PRICE_CENTS) return undefined;
  const mode = MODES.includes(raw.mode as EntryMode) ? (raw.mode as EntryMode) : undefined;
  if (!mode) return undefined;
  const amountUnit = raw.unit && isUnitCode(raw.unit) ? raw.unit : undefined;
  const readable = (v: string | undefined, unit?: UnitCode) => (v && v.length <= 20 && parseAmount(v, unit) !== null ? v : undefined);
  return {
    mode,
    price: (cents / 100).toFixed(2),
    perUnit: PERS.includes(raw.per as PerUnit) ? (raw.per as PerUnit) : undefined,
    amount: readable(raw.amount, amountUnit),
    amountUnit,
    count: readable(raw.count, "each"),
  };
}

/** The size of one item, handed over from Check a price. */
export function cleanSize(size: string | undefined, unit: string | undefined): LogInitial["size"] {
  if (!size || size.length > 20 || !unit || !isUnitCode(unit) || kindOf(unit) === "count") return null;
  return parseAmount(size, unit) === null ? null : { amount: size, unit };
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
  const carriedStore = params.store ? stores.find((s) => storeKey(s.name) === storeKey(params.store!))?.name : undefined;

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
    size: params.size ?? null,
    offer: null,
    trip: null,
    missing: false,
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
        size: null,
        offer: null,
        trip: null,
        missing: false,
      };
    } else initial.missing = true;
    return { products, stores, initial, receipt, done: false as const };
  }

  if (params.product) initial.productName = byId.get(params.product)?.name ?? "";
  if (!initial.productName && params.name) {
    const typed = params.name.trim().replace(/\s+/g, " ").slice(0, 80);
    initial.productName = findByName(products, typed, { loose: true })?.name ?? typed;
  }
  if (listItem) {
    initial.listItemId = listItem.id;
    const planned = { quantity: listItem.quantity, unit: listItem.unit };
    const amount = { quantity: listItem.expectedQuantity, unit: listItem.expectedUnit };
    initial.trip = {
      amount: isAmount(planned) ? planned : null,
      expected: isAmount(amount) && listItem.expectedCents !== null ? { cents: listItem.expectedCents, storeName: listItem.expectedStore ?? "", amount } : null,
    };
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
    // Bought off the list: most likely at this week's good special, at that
    // price. But a receipt is from ONE store: once it's known, only that
    // store's special is filled in, and another store's is just offered.
    const pricing = (await priceProducts([productId], settings)).get(productId);
    const good = (pricing?.specials ?? []).filter((s) => !s.bulk && s.judgement.verdict === "good");
    const ourName = (s: SpecialView) => stores.find((x) => storeKey(x.name) === storeKey(s.storeName))?.name ?? s.storeName;
    const special = carriedStore ? good.find((s) => ourName(s) === carriedStore) : good[0];
    if (special) {
      initial.storeName = ourName(special);
      initial.form = { ...initial.form, ...formFromInput(special.input) };
      initial.isSale = true;
      initial.hint = `Filled in from this week's ${special.storeName} flyer (${special.priceText}). Change it if you paid something else or bought it elsewhere.`;
    } else if (good[0]) {
      initial.offer = { storeName: ourName(good[0]), priceText: good[0].priceText, validTo: good[0].validTo, form: { ...initial.form, ...formFromInput(good[0].input) } };
    }
  }
  return { products, stores, initial, receipt, done: false as const };
}
