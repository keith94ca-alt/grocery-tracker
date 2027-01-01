import "server-only";
import { localDate } from "@/core/dates";
import { dealUrl, isBulkPack } from "@/core/flyer";
import { matchesProduct } from "@/core/match";
import { type NormalizedPrice, type PackSize, type PriceInput, normalize, toKind } from "@/core/prices";
import { type Kind, type UnitCode, isUnitCode, kindOf } from "@/core/units";
import { type Baseline, type Judgement, type PaidPrice, findBaseline, judge } from "@/core/verdict";
import { db } from "./db";
import { activeFlyerItems } from "./flyers";
import type { AppSettings } from "./settings";

const KIND_ORDER: Kind[] = ["mass", "volume", "count"];

export interface PaidRow extends PaidPrice {
  id: number;
  storeId: number;
  input: PriceInput;
  note: string | null;
  /** total handed over, when it was logged off the list */
  tripCents: number | null;
}

export interface SpecialView {
  flyerItemId: number;
  flyerKey: string;
  name: string;
  storeName: string;
  /** as printed, e.g. "$4.49/lb" */
  priceText: string;
  price: NormalizedPrice;
  /** false: per-item price with no known size (comparison may be "?") */
  sizeKnown: boolean;
  sizeOverride: PackSize | null;
  saleStory: string | null;
  validTo: string | null;
  imageUrl: string | null;
  pageUrl: string | null;
  /** the item on Flipp (opens the Flipp app on a phone that has it) */
  flippUrl: string;
  storeLogo: string | null;
  /** the flyer's "reg" price, same terms as priceText */
  regularCents: number | null;
  /** the flyer price as stated (with the household's size, if they gave one) */
  input: PriceInput;
  judgement: Judgement;
  confirmed: boolean;
  /** packages the price is for ("2/$7" = 2) */
  multiBuy: number;
  /** a wholesale case: listed on the item page, never the headline deal */
  bulk: boolean;
}

export interface ProductPricing {
  productId: number;
  name: string;
  category: string;
  kind: Kind;
  baseline: Baseline | null;
  latest: PaidRow | null;
  history: PaidRow[];
  /** latest pack size for this product at any store */
  packSize: PackSize | null;
  /** pack size per store id */
  storePacks: Record<number, PackSize>;
  specials: SpecialView[];
  best: SpecialView | null;
}

/** A size the household entered for a flyer item, if it's a usable weight or volume. */
export function sizeOverride(row: { quantity: number; unit: string } | undefined | null): PackSize | null {
  return row && isUnitCode(row.unit) && kindOf(row.unit) !== "count" && row.quantity > 0 ? { quantity: row.quantity, unit: row.unit } : null;
}

/** A flyer item's price per kg / L / each, using the household's size for per-item specials. */
export function flyerPrice(
  item: { priceCents: number; quantity: number; unit: string; kind: string; centsPerCanonical: number },
  override: PackSize | null,
): NormalizedPrice {
  return override && item.unit === "each"
    ? normalize({ priceCents: item.priceCents, quantity: item.quantity * override.quantity, unit: override.unit })
    : { kind: item.kind as Kind, centsPerCanonical: item.centsPerCanonical };
}

type PriceRecord = Awaited<ReturnType<typeof db.pricePaid.findMany<{ include: { store: true } }>>>[number];

export function toPaidRow(p: PriceRecord): PaidRow {
  return {
    id: p.id,
    storeId: p.storeId,
    kind: p.kind as Kind,
    centsPerCanonical: p.centsPerCanonical,
    storeName: p.store.name,
    paidOn: p.paidOn,
    isSale: p.isSale,
    local: p.store.local,
    input: { priceCents: p.priceCents, quantity: p.quantity, unit: p.unit as UnitCode },
    note: p.note,
    tripCents: p.tripCents,
  };
}

/**
 * Everything needed to judge prices for some products (or all): what was
 * paid, the usual price, and this week's matching specials with verdicts.
 */
export async function priceProducts(
  productIds: number[] | null,
  settings: AppSettings,
  { withFlyers = true }: { withFlyers?: boolean } = {},
): Promise<Map<number, ProductPricing>> {
  const where = productIds ? { id: { in: productIds } } : {};
  const byProduct = productIds ? { productId: { in: productIds } } : {};
  const [products, prices, packs, rules, sizes, flyer] = await Promise.all([
    db.product.findMany({ where, orderBy: { name: "asc" } }),
    db.pricePaid.findMany({ where: byProduct, include: { store: true }, orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }] }),
    db.packSize.findMany({ where: byProduct, orderBy: { updatedAt: "desc" } }),
    db.matchRule.findMany({ where: byProduct }),
    withFlyers ? db.flyerSize.findMany() : Promise.resolve([]),
    withFlyers ? activeFlyerItems() : Promise.resolve(null),
  ]);

  const today = localDate();
  const sizeOf = new Map(sizes.map((s) => [`${s.flyerKey}|${s.storeName}`, s]));
  const rows = new Map<number, PaidRow[]>();
  for (const p of prices) rows.set(p.productId, [...(rows.get(p.productId) ?? []), toPaidRow(p)]);
  // Latest pack size per product (for flyer prices), and per product + store
  // (for prices paid there: Costco's butter pack isn't Sobeys').
  const packOf = new Map<number, PackSize>();
  const storePackOf = new Map<string, PackSize>();
  for (const p of packs) {
    if (!isUnitCode(p.unit)) continue;
    const size = { quantity: p.quantity, unit: p.unit };
    if (!packOf.has(p.productId)) packOf.set(p.productId, size);
    storePackOf.set(`${p.productId}|${p.storeId}`, size);
  }
  const ruleOf = new Map(rules.map((r) => [`${r.productId}|${r.flyerKey}`, r.status]));

  const result = new Map<number, ProductPricing>();
  for (const product of products) {
    const history = rows.get(product.id) ?? [];
    const kind = product.kind as Kind;
    const packSize = packOf.get(product.id) ?? null;
    const comparable = history.map((h) => {
      if (h.kind === kind) return h;
      const pack = storePackOf.get(`${product.id}|${h.storeId}`) ?? packSize;
      const converted = toKind(h, kind, pack);
      return converted ? { ...h, ...converted } : h;
    });
    const baseline = findBaseline(comparable, kind, today, settings.verdict, packSize);

    const specials: SpecialView[] = [];
    const seen = new Set<string>();
    for (const item of flyer?.items ?? []) {
      const rule = ruleOf.get(`${product.id}|${item.flyerKey}`);
      if (rule === "rejected") continue;
      if (rule !== "confirmed" && !matchesProduct(item.name, product.name)) continue;
      const dedupe = `${item.storeName}|${item.flyerKey}|${item.priceCents}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);

      const overrideSize = sizeOverride(sizeOf.get(`${item.flyerKey}|${item.storeName}`));
      const price = flyerPrice(item, overrideSize);
      specials.push({
        flyerItemId: item.id,
        flyerKey: item.flyerKey,
        name: item.name,
        storeName: item.storeName,
        priceText: item.priceText,
        price,
        sizeKnown: item.sizeKnown || overrideSize !== null,
        sizeOverride: overrideSize,
        saleStory: item.saleStory,
        validTo: item.validTo,
        imageUrl: item.imageUrl,
        pageUrl: item.pageUrl,
        flippUrl: dealUrl(item.flippId, item.name, settings.postalCode, item.pageUrl),
        storeLogo: item.merchantLogo,
        regularCents: item.regularCents,
        input:
          overrideSize && item.unit === "each"
            ? { priceCents: item.priceCents, quantity: item.quantity * overrideSize.quantity, unit: overrideSize.unit }
            : { priceCents: item.priceCents, quantity: item.quantity, unit: item.unit as UnitCode },
        judgement: judge(price, baseline, settings.verdict, packSize),
        confirmed: rule === "confirmed",
        multiBuy: item.multiBuy,
        bulk: isBulkPack({ priceCents: item.priceCents, quantity: item.quantity, unit: item.unit as UnitCode }, item.multiBuy),
      });
    }
    // Best first: comparable prices by saving, then the rest by price.
    specials.sort((a, b) => {
      const da = a.judgement.delta;
      const db_ = b.judgement.delta;
      if (da !== null && db_ !== null) return da - db_;
      if (da !== null) return -1;
      if (db_ !== null) return 1;
      // Nothing to compare with: like with like (what this item is compared per first), never $/kg against $/L.
      // Things bought by the package go by what one package costs.
      if (kind === "count") return a.input.priceCents / a.multiBuy - b.input.priceCents / b.multiBuy;
      const rank = (s: SpecialView) => (s.price.kind === kind ? 0 : 1 + KIND_ORDER.indexOf(s.price.kind));
      return rank(a) - rank(b) || a.price.centsPerCanonical - b.price.centsPerCanonical;
    });

    result.set(product.id, {
      productId: product.id,
      name: product.name,
      category: product.category,
      kind,
      baseline,
      latest: history[0] ?? null,
      history,
      packSize,
      storePacks: Object.fromEntries(
        [...storePackOf.entries()].filter(([k]) => k.startsWith(`${product.id}|`)).map(([k, v]) => [Number(k.split("|")[1]), v]),
      ),
      specials,
      best: specials.find((s) => !s.bulk) ?? null,
    });
  }
  return result;
}
