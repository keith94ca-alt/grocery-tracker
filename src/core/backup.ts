/**
 * Full household backup (JSON). Prices are stored as entered; normalized
 * values are recomputed on restore, so a backup can't carry bad math.
 */
import { productCode } from "./barcode";
import { isIsoDate } from "./dates";
import { nameKey, storeKey } from "./names";
import { type Amount, isAmount } from "./quantity";
import { isUnitCode } from "./units";

export const BACKUP_APP = "grocery-tracker";
export const BACKUP_VERSION = 1;

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  stores: { id: number; name: string; local: boolean }[];
  products: { id: number; name: string; category: string; kind: string }[];
  prices: {
    id: number;
    productId: number;
    storeId: number;
    priceCents: number;
    quantity: number;
    unit: string;
    isSale: boolean;
    paidOn: string;
    note: string | null;
    createdAt: string;
    tripCents: number | null;
    expectedCents: number | null;
    expectedStore: string | null;
  }[];
  packSizes: { productId: number; storeId: number; quantity: number; unit: string }[];
  listItems: {
    name: string;
    productId: number | null;
    checked: boolean;
    sortOrder: number;
    createdAt: string;
    quantity: number | null;
    unit: string | null;
    expectedCents: number | null;
    expectedStore: string | null;
    expectedQuantity: number | null;
    expectedUnit: string | null;
  }[];
  matchRules: { productId: number; flyerKey: string; status: string }[];
  flyerSizes: { flyerKey: string; storeName: string; quantity: number; unit: string }[];
  /** item numbers from in-store barcodes (added Dec 2026; optional in older backups) */
  labelCodes: { storeId: number; code: string; productId: number }[];
  /** products' own barcodes (added Jan 2027; optional in older backups) */
  productCodes: { code: string; productId: number }[];
  settings: { key: string; value: string }[];
}

export type ParseResult = { ok: true; backup: Backup } | { ok: false; error: string };

class Invalid extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function arr(o: Obj, key: string): Obj[] {
  const v = o[key];
  // Every backup the app makes has every section: a missing one means a cut-off or edited file.
  if (v === undefined) throw new Invalid(`This backup is incomplete ("${key}" is missing). Nothing was changed.`);
  if (!Array.isArray(v) || !v.every(isObj)) throw new Invalid(`"${key}" must be a list`);
  return v;
}
function int(o: Obj, key: string, where: string, positive = true): number {
  const v = o[key];
  if (typeof v !== "number" || !Number.isInteger(v) || (positive && v <= 0)) throw new Invalid(`${where}: bad ${key}`);
  return v;
}
function num(o: Obj, key: string, where: string): number {
  const v = o[key];
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) throw new Invalid(`${where}: bad ${key}`);
  return v;
}
function str(o: Obj, key: string, where: string, allowEmpty = false): string {
  const v = o[key];
  if (typeof v !== "string" || (!allowEmpty && !v.trim())) throw new Invalid(`${where}: bad ${key}`);
  return v;
}
function bool(o: Obj, key: string, fallback: boolean): boolean {
  return typeof o[key] === "boolean" ? (o[key] as boolean) : fallback;
}
function unit(o: Obj, where: string): string {
  const u = str(o, "unit", where);
  if (!isUnitCode(u)) throw new Invalid(`${where}: unknown unit "${u}"`);
  return u;
}
function date(o: Obj, key: string): string {
  const v = o[key];
  return typeof v === "string" && !Number.isNaN(new Date(v).getTime()) ? v : new Date(0).toISOString();
}

// Added in Dec 2026: older backups don't have these, so they're optional and never a reason to refuse a file.
const optionalCents = (o: Obj, key: string) => (typeof o[key] === "number" && Number.isInteger(o[key]) && (o[key] as number) >= 0 ? (o[key] as number) : null);
const optionalText = (o: Obj, key: string) => (typeof o[key] === "string" && (o[key] as string).trim() ? (o[key] as string) : null);
function amountOr<T>(o: Obj, quantity: string, unit: string, none: { [K in keyof T]: null }, map: (a: Amount) => T): T | { [K in keyof T]: null } {
  const a = { quantity: o[quantity], unit: o[unit] };
  return isAmount(a) ? map(a) : none;
}

/** id -> the id of the first entry with the same name. */
function sameNames(rows: { id: number; name: string }[], key: (name: string) => string): Map<number, number> {
  const first = new Map<string, number>();
  for (const r of rows) if (!first.has(key(r.name))) first.set(key(r.name), r.id);
  return new Map(rows.map((r) => [r.id, first.get(key(r.name))!]));
}

/** Drop later rows with a key already seen (null keys are always kept). */
function firstOfEach<T>(rows: T[], key: (row: T) => string | null): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = key(r);
    if (k === null) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function parseBackup(raw: unknown): ParseResult {
  try {
    if (!isObj(raw) || raw.app !== BACKUP_APP) throw new Invalid("This isn't a Grocery Tracker backup");
    if (typeof raw.version !== "number" || raw.version > BACKUP_VERSION) throw new Invalid("This backup is from a newer version of the app");

    const stores = arr(raw, "stores").map((s, i) => ({ id: int(s, "id", `store ${i + 1}`), name: str(s, "name", `store ${i + 1}`).trim(), local: bool(s, "local", true) }));
    const products = arr(raw, "products").map((p, i) => {
      const kind = str(p, "kind", `item ${i + 1}`);
      if (!["mass", "volume", "count"].includes(kind)) throw new Invalid(`item ${i + 1}: bad kind`);
      return { id: int(p, "id", `item ${i + 1}`), name: str(p, "name", `item ${i + 1}`).trim(), category: str(p, "category", `item ${i + 1}`), kind };
    });
    const storeIds = new Set(stores.map((s) => s.id));
    const productIds = new Set(products.map((p) => p.id));
    if (storeIds.size !== stores.length || productIds.size !== products.length) throw new Invalid("Duplicate ids");
    if (stores.length + products.length === 0) throw new Invalid("This backup is empty. Nothing was changed.");
    // The same name twice (older versions could make "Crème" and "CRÈME") becomes one entry with everything in it.
    const storeIs = sameNames(stores, storeKey);
    const productIs = sameNames(products, nameKey);
    const product = (o: Obj, where: string) => {
      const id = int(o, "productId", where);
      if (!productIds.has(id)) throw new Invalid(`${where}: unknown item ${id}`);
      return productIs.get(id)!;
    };
    const store = (o: Obj, where: string) => {
      const id = int(o, "storeId", where);
      if (!storeIds.has(id)) throw new Invalid(`${where}: unknown store ${id}`);
      return storeIs.get(id)!;
    };

    const prices = arr(raw, "prices").map((p, i) => {
      const where = `price ${i + 1}`;
      const paidOn = str(p, "paidOn", where);
      if (!isIsoDate(paidOn)) throw new Invalid(`${where}: bad date`);
      return {
        id: int(p, "id", where),
        productId: product(p, where),
        storeId: store(p, where),
        priceCents: int(p, "priceCents", where),
        quantity: num(p, "quantity", where),
        unit: unit(p, where),
        isSale: bool(p, "isSale", false),
        paidOn,
        note: typeof p.note === "string" && p.note.trim() ? p.note : null,
        createdAt: date(p, "createdAt"),
        tripCents: optionalCents(p, "tripCents"),
        expectedCents: optionalCents(p, "expectedCents"),
        expectedStore: optionalText(p, "expectedStore"),
      };
    });
    const packSizes = arr(raw, "packSizes").map((p, i) => ({
      productId: product(p, `pack ${i + 1}`),
      storeId: store(p, `pack ${i + 1}`),
      quantity: num(p, "quantity", `pack ${i + 1}`),
      unit: unit(p, `pack ${i + 1}`),
    }));
    const listItems = arr(raw, "listItems").map((l, i) => ({
      name: str(l, "name", `list item ${i + 1}`).trim(),
      productId: l.productId === null || l.productId === undefined ? null : product(l, `list item ${i + 1}`),
      checked: bool(l, "checked", false),
      sortOrder: typeof l.sortOrder === "number" && Number.isInteger(l.sortOrder) ? l.sortOrder : 0,
      createdAt: date(l, "createdAt"),
      ...amountOr(l, "quantity", "unit", { quantity: null, unit: null }, (a) => ({ quantity: a.quantity, unit: a.unit })),
      ...amountOr(l, "expectedQuantity", "expectedUnit", { expectedQuantity: null, expectedUnit: null }, (a) => ({ expectedQuantity: a.quantity, expectedUnit: a.unit })),
      expectedCents: optionalCents(l, "expectedCents"),
      expectedStore: optionalText(l, "expectedStore"),
    }));
    const matchRules = arr(raw, "matchRules").map((m, i) => {
      const status = str(m, "status", `match ${i + 1}`);
      if (status !== "confirmed" && status !== "rejected") throw new Invalid(`match ${i + 1}: bad status`);
      return { productId: product(m, `match ${i + 1}`), flyerKey: str(m, "flyerKey", `match ${i + 1}`, true), status };
    });
    const flyerSizes = arr(raw, "flyerSizes").map((f, i) => ({
      flyerKey: str(f, "flyerKey", `flyer size ${i + 1}`, true),
      storeName: str(f, "storeName", `flyer size ${i + 1}`),
      quantity: num(f, "quantity", `flyer size ${i + 1}`),
      unit: unit(f, `flyer size ${i + 1}`),
    }));
    const labelCodes = (raw.labelCodes === undefined ? [] : arr(raw, "labelCodes")).map((c, i) => {
      const code = str(c, "code", `label code ${i + 1}`);
      if (!/^\d{5}$/.test(code)) throw new Invalid(`label code ${i + 1}: bad code`);
      return { storeId: store(c, `label code ${i + 1}`), code, productId: product(c, `label code ${i + 1}`) };
    });
    const productCodes = (raw.productCodes === undefined ? [] : arr(raw, "productCodes")).map((c, i) => {
      const code = str(c, "code", `barcode ${i + 1}`);
      if (productCode(code) !== code) throw new Invalid(`barcode ${i + 1}: bad code`);
      return { code, productId: product(c, `barcode ${i + 1}`) };
    });
    const settings = arr(raw, "settings").map((s, i) => ({ key: str(s, "key", `setting ${i + 1}`), value: str(s, "value", `setting ${i + 1}`, true) }));

    const unique = <T,>(items: T[], key: (t: T) => string, what: string) => {
      if (new Set(items.map(key)).size !== items.length) throw new Invalid(`Duplicate ${what}`);
    };
    unique(prices, (p) => String(p.id), "price ids");
    unique(flyerSizes, (f) => `${f.flyerKey}|${f.storeName}`, "flyer sizes");
    unique(settings, (s) => s.key, "settings");

    return {
      ok: true,
      backup: {
        app: BACKUP_APP,
        version: raw.version,
        exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
        stores: stores.filter((s) => storeIs.get(s.id) === s.id),
        products: products.filter((p) => productIs.get(p.id) === p.id),
        prices,
        packSizes: firstOfEach(packSizes, (p) => `${p.productId}|${p.storeId}`),
        listItems: firstOfEach(listItems, (l) => (l.productId !== null && !l.checked ? `open ${l.productId}` : null)),
        matchRules: firstOfEach(matchRules, (m) => `${m.productId}|${m.flyerKey}`),
        flyerSizes,
        labelCodes: firstOfEach(labelCodes, (c) => `${c.storeId}|${c.code}`),
        productCodes: firstOfEach(productCodes, (c) => c.code),
        settings,
      },
    };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    throw e;
  }
}
