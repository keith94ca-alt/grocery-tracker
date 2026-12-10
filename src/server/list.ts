import "server-only";
import { categoryOrder } from "@/core/categories";
import { buildPlan, type ShoppingPlan } from "@/core/plan";
import type { Kind } from "@/core/units";
import type { Baseline } from "@/core/verdict";
import { db } from "./db";
import { UserError } from "./errors";
import { ensureFlyerQueries, flyerStatus, getStoreLogos, maybeRefreshFlyers } from "./flyers";
import { type PaidRow, type SpecialView, priceProducts } from "./pricing";
import { cleanName, findOrCreateProduct } from "./products";
import { getSettings, type AppSettings } from "./settings";

export interface ListRowView {
  id: number;
  name: string;
  checked: boolean;
  productId: number | null;
  category: string;
  kind: Kind | null;
  baseline: Baseline | null;
  latest: Pick<PaidRow, "kind" | "centsPerCanonical" | "storeName" | "paidOn" | "local"> | null;
  best: SpecialView | null;
  moreSpecials: number;
}

export interface ListView {
  rows: ListRowView[];
  plan: ShoppingPlan;
  products: { id: number; name: string }[];
  unitPref: AppSettings["unitPref"];
  /** store logos by logoKey(name) */
  logos: Record<string, string>;
  flyers: { weekStart: string; items: number; searches: number; failedSearches: number };
  updatedAt: string;
}

export async function getListView(): Promise<ListView> {
  maybeRefreshFlyers();
  const settings = await getSettings();
  // Every list row should point at an item (older data may not).
  for (const orphan of await db.listItem.findMany({ where: { productId: null } })) {
    const product = await findOrCreateProduct(orphan.name);
    await db.listItem.update({ where: { id: orphan.id }, data: { productId: product.id, name: product.name } });
  }
  const [items, products, status, logos] = await Promise.all([
    db.listItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    db.product.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    flyerStatus(),
    getStoreLogos(),
  ]);
  const ids = [...new Set(items.map((i) => i.productId).filter((x): x is number => x !== null))];
  const pricing = await priceProducts(ids, settings);

  const rows: ListRowView[] = items.map((i) => {
    const p = i.productId !== null ? pricing.get(i.productId) : undefined;
    return {
      id: i.id,
      name: p?.name ?? i.name,
      checked: i.checked,
      productId: i.productId,
      category: p?.category ?? "Other",
      kind: p?.kind ?? null,
      baseline: p?.baseline ?? null,
      latest: p?.latest
        ? { kind: p.latest.kind, centsPerCanonical: p.latest.centsPerCanonical, storeName: p.latest.storeName, paidOn: p.latest.paidOn, local: p.latest.local }
        : null,
      best: p?.best ?? null,
      moreSpecials: Math.max(0, (p?.specials.length ?? 0) - 1),
    };
  });
  rows.sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || a.name.localeCompare(b.name));

  const plan = buildPlan(
    rows
      .filter((r) => !r.checked)
      .map((r) => ({
        name: r.name,
        special: r.best ? { storeName: r.best.storeName, verdict: r.best.judgement.verdict, delta: r.best.judgement.delta } : null,
        usualStore: r.baseline?.storeName ?? null,
      })),
  );

  return {
    rows,
    plan,
    products,
    unitPref: settings.unitPref,
    logos,
    flyers: { weekStart: status.weekStart, items: status.items, searches: status.searches, failedSearches: status.failedSearches },
    updatedAt: new Date().toISOString(),
  };
}

/** Add by name. Reuses an existing item (any case) and never duplicates an open row. */
export async function addToList(name: string) {
  const clean = cleanName(name);
  if (!clean) throw new UserError("Type an item to add");
  const product = await findOrCreateProduct(clean);
  const open = await db.listItem.findFirst({ where: { productId: product.id, checked: false } });
  if (open) return { item: open, alreadyThere: true };
  const max = await db.listItem.aggregate({ _max: { sortOrder: true } });
  const item = await db.listItem.create({
    data: { name: product.name, productId: product.id, sortOrder: (max._max.sortOrder ?? 0) + 1 },
  });
  // Look it up in this week's flyers in the background.
  ensureFlyerQueries([product.name]).catch((e) => console.warn("[flyers]", String(e)));
  return { item, alreadyThere: false };
}

export async function setChecked(id: number, checked: boolean) {
  await db.listItem.update({ where: { id }, data: { checked, checkedAt: checked ? new Date() : null } });
}

export async function removeFromList(id: number) {
  await db.listItem.delete({ where: { id } });
}

export async function clearDone() {
  const { count } = await db.listItem.deleteMany({ where: { checked: true } });
  return count;
}
