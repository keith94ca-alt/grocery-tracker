/**
 * Convert v1 data (rows read from the old SQLite file) into v2 records.
 * Pure: no database access, so it can be tested against real-shaped rows.
 */
import { CATEGORIES, guessCategory } from "./categories";
import { v1TimestampToDate } from "./dates";
import { dollarsToCents, normalize } from "./prices";
import type { Kind, UnitCode } from "./units";

export interface V1Item {
  id: number;
  name: string;
  category: string | null;
  unit: string | null;
  targetPrice?: number | null;
}

export interface V1PriceEntry {
  id: number;
  itemId: number;
  price: number;
  quantity: number | null;
  unit: string | null;
  store: string;
  source: string | null;
  priceType: string | null;
  date: Date | string | number;
  notes: string | null;
}

export interface V1ListItem {
  id: number;
  name: string;
  checked: boolean | number;
  itemId: number | null;
  sortOrder: number | null;
}

export interface V1Store {
  id: number;
  name: string;
}

export interface V1Data {
  items: V1Item[];
  entries: V1PriceEntry[];
  list: V1ListItem[];
  stores: V1Store[];
}

export interface ImportedStore { key: string; name: string }
export interface ImportedProduct { v1Id: number; name: string; category: string; kind: Kind }
export interface ImportedPrice {
  v1Id: number;
  productV1Id: number;
  storeKey: string;
  priceCents: number;
  quantity: number;
  unit: UnitCode;
  kind: Kind;
  centsPerCanonical: number;
  isSale: boolean;
  paidOn: string;
  note: string | null;
}
export interface ImportedListItem { name: string; productV1Id: number | null; checked: boolean; sortOrder: number }

export interface ImportReport {
  products: number;
  prices: number;
  stores: number;
  listItems: number;
  skipped: { what: string; why: string }[];
  notes: string[];
}

export interface V2Import {
  stores: ImportedStore[];
  products: ImportedProduct[];
  prices: ImportedPrice[];
  list: ImportedListItem[];
  report: ImportReport;
}

/** v1 unit label -> how to express that entry's quantity in v2 units. */
const V1_UNITS: Record<string, { unit: UnitCode; factor: number }> = {
  "per lb": { unit: "lb", factor: 1 },
  "per kg": { unit: "kg", factor: 1 },
  "per 100g": { unit: "g", factor: 100 },
  "per L": { unit: "L", factor: 1 },
  "per 100mL": { unit: "mL", factor: 100 },
  each: { unit: "each", factor: 1 },
  "per dozen": { unit: "each", factor: 12 },
  "per bunch": { unit: "each", factor: 1 },
  "per pack": { unit: "each", factor: 1 },
};

const KIND_OF_V1_UNIT = (u: string | null): Kind | null => {
  const m = u ? V1_UNITS[u] : undefined;
  if (!m) return null;
  return m.unit === "each" ? "count" : m.unit === "L" || m.unit === "mL" ? "volume" : "mass";
};

/** v1's category if it's one of ours (any case), otherwise a guess from the name. */
function v2Category(item: V1Item): string {
  const v1 = item.category?.trim().toLowerCase();
  const known = CATEGORIES.find((c) => c.toLowerCase() === v1);
  if (known && known !== "Other") return known;
  return guessCategory(item.name);
}

export function storeKey(name: string): string {
  return name.trim().toLowerCase().replace(/[.'’]/g, "").replace(/\s+/g, " ");
}

function toDate(v: Date | string | number): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "number") return new Date(v);
  const asNum = Number(v);
  const d = Number.isFinite(asNum) && /^\d+$/.test(v.trim()) ? new Date(asNum) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const truthy = (v: boolean | number) => v === true || v === 1;

export function convertV1(data: V1Data): V2Import {
  const skipped: ImportReport["skipped"] = [];
  const notes: string[] = [];
  const itemById = new Map(data.items.map((i) => [i.id, i]));

  // Stores: v1's store table plus any store names typed on price entries.
  const stores = new Map<string, ImportedStore>();
  const addStore = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const key = storeKey(trimmed);
    if (!stores.has(key)) stores.set(key, { key, name: trimmed });
    return key;
  };
  for (const s of data.stores) addStore(s.name);

  // Prices: only what was actually paid. v1 "flyer" entries were noted flyer
  // deals, not purchases.
  const prices: ImportedPrice[] = [];
  for (const e of data.entries) {
    const item = itemById.get(e.itemId);
    const when = toDate(e.date);
    const label = `${item?.name ?? `item #${e.itemId}`} at ${e.store} (${when ? v1TimestampToDate(when) : "no date"})`;
    if (!item) { skipped.push({ what: label, why: "its item no longer exists" }); continue; }
    if (e.source === "flyer") { skipped.push({ what: label, why: "flyer note, not a price you paid" }); continue; }
    if (!(e.price > 0)) { skipped.push({ what: label, why: "no price" }); continue; }
    const mapping = V1_UNITS[e.unit ?? ""] ?? V1_UNITS[item.unit ?? ""];
    if (!mapping) { skipped.push({ what: label, why: `unknown unit "${e.unit ?? item.unit}"` }); continue; }
    const date = toDate(e.date);
    if (!date) { skipped.push({ what: label, why: "unreadable date" }); continue; }
    const storeKeyValue = addStore(e.store);
    if (!storeKeyValue) { skipped.push({ what: label, why: "no store" }); continue; }

    const qty = (e.quantity && e.quantity > 0 ? e.quantity : 1) * mapping.factor;
    const input = { priceCents: dollarsToCents(e.price), quantity: qty, unit: mapping.unit };
    const norm = normalize(input);
    prices.push({
      v1Id: e.id,
      productV1Id: item.id,
      storeKey: storeKeyValue,
      ...input,
      kind: norm.kind,
      centsPerCanonical: norm.centsPerCanonical,
      isSale: e.priceType === "sale",
      paidOn: v1TimestampToDate(date),
      note: e.notes?.trim() || null,
    });
  }

  // Products: kind comes from how they were actually bought. v1 sometimes
  // overwrote the item's own unit (e.g. drumsticks saved as "per L").
  const products: ImportedProduct[] = data.items.map((item) => {
    const counts = new Map<Kind, number>();
    for (const p of prices) if (p.productV1Id === item.id) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
    let kind: Kind | null = null;
    let best = 0;
    for (const k of ["mass", "volume", "count"] as Kind[]) {
      const c = counts.get(k) ?? 0;
      if (c > best) { best = c; kind = k; }
    }
    const fromItem = KIND_OF_V1_UNIT(item.unit);
    if (kind && fromItem && kind !== fromItem) {
      notes.push(`${item.name}: v1 said "${item.unit}" but it was bought by ${kind === "mass" ? "weight" : kind}, so it's tracked by ${kind === "mass" ? "weight" : kind}.`);
    }
    return { v1Id: item.id, name: item.name.trim(), category: v2Category(item), kind: kind ?? fromItem ?? "count" };
  });

  const targets = data.items.filter((i) => i.targetPrice && i.targetPrice > 0).length;
  if (targets > 0) notes.push(`${targets} target price(s) not imported: v2 judges prices against what you paid instead.`);

  // Shopping list: link to a product by id, or by name.
  const byName = new Map(data.items.map((i) => [i.name.trim().toLowerCase(), i.id]));
  const list: ImportedListItem[] = data.list
    .filter((l) => l.name.trim())
    .map((l, idx) => ({
      name: l.name.trim(),
      productV1Id:
        (l.itemId !== null && itemById.has(l.itemId) ? l.itemId : null) ??
        byName.get(l.name.trim().toLowerCase()) ??
        null,
      checked: truthy(l.checked),
      sortOrder: l.sortOrder ?? idx,
    }));

  return {
    stores: [...stores.values()],
    products,
    prices,
    list,
    report: {
      products: products.length,
      prices: prices.length,
      stores: stores.size,
      listItems: list.length,
      skipped,
      notes,
    },
  };
}
