import "server-only";
import { db } from "./db";
import { localDate } from "@/core/dates";
import type { NormalizedPrice, PackSize, PriceInput } from "@/core/prices";
import type { Kind, UnitCode } from "@/core/units";
import { type Baseline, type Judgement, type PaidPrice, type VerdictSettings, findBaseline, judge } from "@/core/verdict";

export interface PaidRow extends PaidPrice {
  id: number;
  input: PriceInput;
  note: string | null;
}

export interface ProductSummary {
  id: number;
  name: string;
  category: string;
  kind: Kind;
  count: number;
  latest: PaidRow | null;
  baseline: Baseline | null;
}

type PriceWithStore = Awaited<ReturnType<typeof loadPrices>>[number];

function loadPrices(where: { productId?: number } = {}) {
  return db.pricePaid.findMany({
    where,
    include: { store: true },
    orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }],
  });
}

function toPaidRow(p: PriceWithStore): PaidRow {
  return {
    id: p.id,
    kind: p.kind as Kind,
    centsPerCanonical: p.centsPerCanonical,
    storeName: p.store.name,
    paidOn: p.paidOn,
    isSale: p.isSale,
    local: p.store.local,
    input: { priceCents: p.priceCents, quantity: p.quantity, unit: p.unit as UnitCode },
    note: p.note,
  };
}

/** Latest pack size recorded for a product at any store. */
async function packSizes(productIds?: number[]): Promise<Map<number, PackSize>> {
  const rows = await db.packSize.findMany({
    where: productIds ? { productId: { in: productIds } } : undefined,
    orderBy: { updatedAt: "desc" },
  });
  const map = new Map<number, PackSize>();
  for (const r of rows) if (!map.has(r.productId)) map.set(r.productId, { quantity: r.quantity, unit: r.unit as UnitCode });
  return map;
}

export async function getProductSummaries(settings: VerdictSettings): Promise<ProductSummary[]> {
  const [products, prices, packs] = await Promise.all([
    db.product.findMany({ orderBy: { name: "asc" } }),
    loadPrices(),
    packSizes(),
  ]);
  const today = localDate();
  const byProduct = new Map<number, PaidRow[]>();
  for (const p of prices) {
    const list = byProduct.get(p.productId) ?? [];
    list.push(toPaidRow(p));
    byProduct.set(p.productId, list);
  }
  return products.map((p) => {
    const rows = byProduct.get(p.id) ?? [];
    const kind = p.kind as Kind;
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      kind,
      count: rows.length,
      latest: rows[0] ?? null,
      baseline: findBaseline(rows, kind, today, settings, packs.get(p.id)),
    };
  });
}

export interface ProductDetail {
  id: number;
  name: string;
  category: string;
  kind: Kind;
  packSize: PackSize | null;
  baseline: Baseline | null;
  history: (PaidRow & { judgement: Judgement })[];
}

export async function getProductDetail(id: number, settings: VerdictSettings): Promise<ProductDetail | null> {
  const product = await db.product.findUnique({ where: { id } });
  if (!product) return null;
  const [prices, packs] = await Promise.all([loadPrices({ productId: id }), packSizes([id])]);
  const rows = prices.map(toPaidRow);
  const kind = product.kind as Kind;
  const packSize = packs.get(id) ?? null;
  const baseline = findBaseline(rows, kind, localDate(), settings, packSize);
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    kind,
    packSize,
    baseline,
    history: rows.map((r) => ({ ...r, judgement: judge(r as NormalizedPrice, baseline, settings, packSize) })),
  };
}

export interface ListRow {
  id: number;
  name: string;
  checked: boolean;
  productId: number | null;
  latest: PaidRow | null;
}

export async function getList(): Promise<ListRow[]> {
  const items = await db.listItem.findMany({ orderBy: [{ checked: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }] });
  const productIds = items.map((i) => i.productId).filter((x): x is number => x !== null);
  const prices = productIds.length
    ? await db.pricePaid.findMany({
        where: { productId: { in: productIds } },
        include: { store: true },
        orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }],
      })
    : [];
  const latest = new Map<number, PaidRow>();
  for (const p of prices) if (!latest.has(p.productId)) latest.set(p.productId, toPaidRow(p));
  return items.map((i) => ({
    id: i.id,
    name: i.name,
    checked: i.checked,
    productId: i.productId,
    latest: i.productId !== null ? (latest.get(i.productId) ?? null) : null,
  }));
}

export async function getStores() {
  const stores = await db.store.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { prices: true } } } });
  return stores.map((s) => ({ id: s.id, name: s.name, local: s.local, prices: s._count.prices }));
}

export async function getCounts() {
  const [products, prices, stores, listItems] = await Promise.all([
    db.product.count(),
    db.pricePaid.count(),
    db.store.count(),
    db.listItem.count(),
  ]);
  return { products, prices, stores, listItems };
}
