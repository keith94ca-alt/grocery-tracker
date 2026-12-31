import "server-only";
import { categoryOrder } from "@/core/categories";
import { cleanName } from "@/core/names";
import { type Amount, isAmount } from "@/core/quantity";
import { type TripEstimate, cheapest, estimateTrip } from "@/core/trip";
import { buildPlan, type ShoppingPlan } from "@/core/plan";
import type { Kind } from "@/core/units";
import type { Baseline } from "@/core/verdict";
import { db } from "./db";
import { UserError } from "./errors";
import { ensureFlyerQueries, flyerStatus, getStoreLogos, maybeRefreshFlyers } from "./flyers";
import { type PaidRow, type ProductPricing, type SpecialView, priceProducts } from "./pricing";
import { locked } from "./lock";
import { findOrCreateProduct } from "./products";
import { getSettings, type AppSettings } from "./settings";
import { getTrips, offersFor, suggestedAmount } from "./trips";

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
  /** how much to buy, when someone set it */
  amount: Amount | null;
  /** otherwise: what was bought last time (sold by weight only) */
  suggested: Amount | null;
}

export interface TripSummary {
  date: string;
  cents: number;
  diffCents: number | null;
}

export interface ListView {
  rows: ListRowView[];
  plan: ShoppingPlan;
  /** what everything on the list costs at its cheapest right now */
  estimate: TripEstimate;
  lastTrip: TripSummary | null;
  products: { id: number; name: string }[];
  unitPref: AppSettings["unitPref"];
  /** store logos by logoKey(name) */
  logos: Record<string, string>;
  flyers: { weekStart: string; items: number; searches: number; failedSearches: number; fetching: boolean };
  /** when the server read this: a phone keeps the newest copy it has seen */
  updatedAt: string;
}

export async function getListView(): Promise<ListView> {
  // Stamped before reading, so a slow answer can never look newer than a change made meanwhile.
  const updatedAt = new Date().toISOString();
  maybeRefreshFlyers();
  const settings = await getSettings();
  // Every list row should point at an item (older data may not).
  for (const orphan of await db.listItem.findMany({ where: { productId: null } })) {
    const product = await locked(() => findOrCreateProduct(orphan.name));
    await db.listItem.update({ where: { id: orphan.id }, data: { productId: product.id, name: product.name } });
  }
  const [items, products, status, logos, trips] = await Promise.all([
    db.listItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    db.product.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    flyerStatus(),
    getStoreLogos(),
    getTrips({ limit: 1 }),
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
      amount: setAmountOf(i),
      suggested: p ? suggestedAmount(p) : null,
    };
  });
  rows.sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || a.name.localeCompare(b.name));

  const plan = buildPlan(
    rows
      .filter((r) => !r.checked)
      .map((r) => ({
        name: r.name,
        special: r.best ? { storeName: r.best.storeName, verdict: r.best.judgement.verdict, delta: r.best.judgement.delta, validTo: r.best.validTo } : null,
        usualStore: r.baseline?.storeName ?? null,
      })),
  );

  const estimate = estimateTrip(
    rows.map((r) => {
      const p = r.productId !== null ? pricing.get(r.productId) : undefined;
      return { name: r.name, amount: amountToBuy(r), offers: p ? offersFor(p, settings) : [] };
    }),
  );
  const last = trips[0];

  return {
    rows,
    plan,
    estimate,
    lastTrip: last ? { date: last.date, cents: last.cents, diffCents: last.compared.items ? last.compared.cents - last.compared.expectedCents : null } : null,
    products,
    unitPref: settings.unitPref,
    logos,
    flyers: { weekStart: status.weekStart, items: status.items, searches: status.searches, failedSearches: status.failedSearches, fetching: status.fetching },
    updatedAt,
  };
}

function setAmountOf(row: { quantity: number | null; unit: string | null }): Amount | null {
  const a = { quantity: row.quantity, unit: row.unit };
  return isAmount(a) ? a : null;
}

/** One package unless said otherwise; something sold by weight needs a weight. */
export function amountToBuy(row: { amount: Amount | null; suggested: Amount | null; kind: Kind | null }): Amount | null {
  return row.amount ?? row.suggested ?? (row.kind === "mass" ? null : { quantity: 1, unit: "each" });
}

function checkAmount(amount: unknown): Amount | null {
  if (amount === null || amount === undefined) return null;
  const a = amount as { quantity: unknown; unit: unknown };
  if (typeof amount !== "object" || !isAmount(a)) throw new UserError("That amount can't be right");
  return { quantity: a.quantity, unit: a.unit };
}

/** Add by name. Reuses an existing item (any case, singular or plural) and never duplicates an open row. */
export async function addToList(name: string, howMuch?: unknown) {
  const clean = cleanName(name);
  if (!clean) throw new UserError("Type an item to add");
  const amount = checkAmount(howMuch);
  return locked(async () => {
    const product = await findOrCreateProduct(clean);
    const open = await db.listItem.findFirst({ where: { productId: product.id, checked: false } });
    if (open) {
      // "2 milk" when Milk is already there: now it's 2.
      const item = amount ? await db.listItem.update({ where: { id: open.id }, data: amount }) : open;
      return { item, alreadyThere: true };
    }
    const max = await db.listItem.aggregate({ _max: { sortOrder: true } });
    const item = await db.listItem.create({
      data: { name: product.name, productId: product.id, sortOrder: (max._max.sortOrder ?? 0) + 1, ...(amount ?? {}) },
    });
    // Look it up in this week's flyers in the background.
    ensureFlyerQueries([product.name]).catch((e) => console.warn("[flyers]", String(e)));
    return { item, alreadyThere: false };
  });
}

export async function setAmount(id: number, howMuch: unknown) {
  const amount = checkAmount(howMuch);
  await locked(() => db.listItem.update({ where: { id }, data: amount ?? { quantity: null, unit: null } }));
}

/** The cheapest way to buy it right now, remembered when it's ticked off: by the time it's logged the flyers may have changed. */
async function projection(p: ProductPricing | undefined, amount: Amount | null, settings: AppSettings) {
  const none = { expectedCents: null, expectedStore: null, expectedQuantity: null, expectedUnit: null };
  if (!p) return none;
  // No weight given: project one kilo, and scale it to what was really bought when it's logged.
  const pick = cheapest({ name: p.name, offers: offersFor(p, settings), amount: amountToBuy({ amount, suggested: suggestedAmount(p), kind: p.kind }) ?? { quantity: 1, unit: "kg" } });
  return pick ? { expectedCents: pick.cents, expectedStore: pick.storeName, expectedQuantity: pick.amount.quantity, expectedUnit: pick.amount.unit } : none;
}

export async function setChecked(id: number, checked: boolean) {
  const settings = await getSettings();
  await locked(async () => {
    const before = await db.listItem.findUniqueOrThrow({ where: { id } });
    if (checked && before.checked) return; // sent twice: keep the projection from the first time
    const pricing = checked && before.productId !== null ? (await priceProducts([before.productId], settings)).get(before.productId) : undefined;
    const row = await db.listItem.update({
      where: { id },
      data: { checked, checkedAt: checked ? new Date() : null, ...(await projection(pricing, setAmountOf(before), settings)) },
    });
    // Un-ticking something that was added again meanwhile: one open row is enough.
    if (!checked && row.productId !== null) {
      const twin = await db.listItem.findFirst({ where: { productId: row.productId, checked: false, id: { not: id } } });
      if (twin) await db.listItem.delete({ where: { id } });
    }
  });
}

const DAY_MS = 86_400_000;

export async function removeFromList(id: number) {
  await locked(async () => {
    const row = await db.listItem.delete({ where: { id } });
    if (row.checked || row.productId === null) return;
    // A typo ("Mlik") shouldn't live in Items forever: forget an item made today that was never used.
    await db.product.deleteMany({
      where: {
        id: row.productId,
        createdAt: { gt: new Date(Date.now() - DAY_MS) },
        prices: { none: {} },
        listItems: { none: {} },
        packSizes: { none: {} },
        matchRules: { none: {} },
      },
    });
  });
}

/** Clear ticked rows: the ones that were on the screen when Clear was tapped, not ones ticked since on the other phone. */
export async function clearDone(ids: number[] | null) {
  const { count } = await locked(() => db.listItem.deleteMany({ where: { checked: true, ...(ids ? { id: { in: ids } } : {}) } }));
  return count;
}
