/**
 * Full household backup (JSON). Prices are stored as entered; normalized
 * values are recomputed on restore, so a backup can't carry bad math.
 */
import { isIsoDate } from "./dates";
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
  }[];
  packSizes: { productId: number; storeId: number; quantity: number; unit: string }[];
  listItems: { name: string; productId: number | null; checked: boolean; sortOrder: number; createdAt: string }[];
  matchRules: { productId: number; flyerKey: string; status: string }[];
  flyerSizes: { flyerKey: string; storeName: string; quantity: number; unit: string }[];
  settings: { key: string; value: string }[];
}

export type ParseResult = { ok: true; backup: Backup } | { ok: false; error: string };

class Invalid extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function arr(o: Obj, key: string): Obj[] {
  const v = o[key];
  if (v === undefined) return [];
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
    if (new Set(stores.map((s) => s.name.toLowerCase())).size !== stores.length) throw new Invalid("Duplicate store names");
    if (new Set(products.map((p) => p.name.toLowerCase())).size !== products.length) throw new Invalid("Duplicate item names");
    const product = (o: Obj, where: string) => {
      const id = int(o, "productId", where);
      if (!productIds.has(id)) throw new Invalid(`${where}: unknown item ${id}`);
      return id;
    };
    const store = (o: Obj, where: string) => {
      const id = int(o, "storeId", where);
      if (!storeIds.has(id)) throw new Invalid(`${where}: unknown store ${id}`);
      return id;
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
    const settings = arr(raw, "settings").map((s, i) => ({ key: str(s, "key", `setting ${i + 1}`), value: str(s, "value", `setting ${i + 1}`, true) }));

    const unique = <T,>(items: T[], key: (t: T) => string, what: string) => {
      if (new Set(items.map(key)).size !== items.length) throw new Invalid(`Duplicate ${what}`);
    };
    unique(prices, (p) => String(p.id), "price ids");
    unique(packSizes, (p) => `${p.productId}|${p.storeId}`, "pack sizes");
    unique(matchRules, (m) => `${m.productId}|${m.flyerKey}`, "match rules");
    unique(flyerSizes, (f) => `${f.flyerKey}|${f.storeName}`, "flyer sizes");
    unique(settings, (s) => s.key, "settings");

    return {
      ok: true,
      backup: {
        app: BACKUP_APP,
        version: raw.version,
        exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
        stores,
        products,
        prices,
        packSizes,
        listItems,
        matchRules,
        flyerSizes,
        settings,
      },
    };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    throw e;
  }
}
