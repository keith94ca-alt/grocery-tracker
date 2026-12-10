/**
 * Reading prices out of Flipp flyer items.
 *
 * Order of trust:
 *  1. An explicit per-weight/volume price ("$4.49/lb", "/100 g"): the tag says
 *     what the price is per, so it wins over any size in the product name.
 *  2. A multi-buy ("2/$7"), using the size in the name when there is one.
 *  3. A size in the product name ("Ground Beef 454 g", "12 x 355 mL").
 *  4. Otherwise it's a per-item price with an unknown size.
 */
import { dollarsToCents, formatCents, normalize, type NormalizedPrice, type PriceInput } from "./prices";
import { parseUnit, type UnitCode, kindOf } from "./units";

/** The subset of Flipp's item JSON we use. */
export interface RawFlippItem {
  id: number;
  name?: string | null;
  current_price?: number | string | null;
  original_price?: number | string | null;
  pre_price_text?: string | null;
  post_price_text?: string | null;
  sale_story?: string | null;
  merchant_name?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
  clean_image_url?: string | null;
  page_destination_url?: string | null;
}

export type FlyerPriceSource = "per-unit" | "multi-buy" | "size-in-name" | "item";

export interface ParsedFlyerPrice {
  input: PriceInput;
  source: FlyerPriceSource;
  /** False when it's a per-item price and we don't know the item's size. */
  sizeKnown: boolean;
}

const SIZE_UNIT = String.raw`(kg|g|lbs?|oz|ml|l)`;
const N = String.raw`(\d+(?:\.\d+)?)`;

/** Size stated in a product name, e.g. "454 g", "2 kg", "12 x 355 mL", "4x95/100 g". */
export function parseSizeFromName(name: string): { quantity: number; unit: UnitCode } | null {
  // Ranges like "350-454 g" or "1.36 - 2.27 kg" are ambiguous: don't guess.
  if (new RegExp(String.raw`${N}\s*(?:-|–|to)\s*${N}\s*${SIZE_UNIT}\b`, "i").test(name)) return null;

  // Multipacks: "12 x 355 mL", "4x95/100 g" (two variants, take the first size)
  const multi = name.match(new RegExp(String.raw`(\d+)\s*[x×]\s*${N}\s*(?:/\s*\d+(?:\.\d+)?\s*)?${SIZE_UNIT}\b`, "i"));
  if (multi) {
    const unit = parseUnit(multi[3]!);
    const count = parseInt(multi[1]!, 10);
    const each = parseFloat(multi[2]!);
    if (unit && count > 0 && each > 0) return { quantity: count * each, unit };
  }

  const single = name.match(new RegExp(String.raw`${N}\s*${SIZE_UNIT}\b`, "i"));
  if (single) {
    const unit = parseUnit(single[2]!);
    const qty = parseFloat(single[1]!);
    if (unit && qty > 0) return { quantity: qty, unit };
  }

  // Counts: "12 pk", "6 ct", "24 pack"
  const count = name.match(/(\d+)\s*(?:pk|pack|ct|count)\b/i);
  if (count) {
    const qty = parseInt(count[1]!, 10);
    if (qty > 0) return { quantity: qty, unit: "each" };
  }
  return null;
}

/** A per-weight/volume unit stated in post_price_text: "LB", "/lb", "/kg", "/100 g", "/100ML". */
function parsePerUnit(postPriceText: string | null | undefined): { quantity: number; unit: UnitCode } | null {
  if (!postPriceText) return null;
  const m = postPriceText.trim().match(/^\/?\s*(?:per\s+)?(\d+(?:\.\d+)?)?\s*([a-z]+\.?)/i);
  if (!m) return null;
  const unit = parseUnit(m[2]!);
  if (!unit || kindOf(unit) === "count") return null;
  const qty = m[1] ? parseFloat(m[1]) : 1;
  return qty > 0 ? { quantity: qty, unit } : null;
}

/** Multi-buy count from pre_price_text: "2/", "2 for", "3 /". */
function parseMultiBuy(prePriceText: string | null | undefined): number | null {
  if (!prePriceText) return null;
  const m = prePriceText.trim().match(/^(\d+)\s*(?:\/|for)\s*$/i);
  if (!m) return null;
  const n = parseInt(m[1]!, 10);
  return n > 1 ? n : null;
}

function toNumber(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export function parseFlyerPrice(raw: RawFlippItem): ParsedFlyerPrice | null {
  const price = toNumber(raw.current_price);
  if (price === null || price <= 0) return null; // "save 25%" style items have no price
  const priceCents = dollarsToCents(price);

  const perUnit = parsePerUnit(raw.post_price_text);
  if (perUnit) return { input: { priceCents, ...perUnit }, source: "per-unit", sizeKnown: true };

  const size = parseSizeFromName(raw.name ?? "");
  const multi = parseMultiBuy(raw.pre_price_text);
  if (multi) {
    if (size) {
      return { input: { priceCents, quantity: multi * size.quantity, unit: size.unit }, source: "multi-buy", sizeKnown: true };
    }
    return { input: { priceCents, quantity: multi, unit: "each" }, source: "multi-buy", sizeKnown: false };
  }

  if (size) return { input: { priceCents, ...size }, source: "size-in-name", sizeKnown: true };
  return { input: { priceCents, quantity: 1, unit: "each" }, source: "item", sizeKnown: false };
}

/** The price as the flyer printed it: "$4.49/lb", "2/$7.00", "$5.99". */
export function flyerPriceText(raw: RawFlippItem): string | null {
  const price = toNumber(raw.current_price);
  if (price === null || price <= 0) return null;
  const pre = (raw.pre_price_text ?? "").trim();
  const post = (raw.post_price_text ?? "").trim().replace(/^\//, "");
  const money = formatCents(dollarsToCents(price));
  return `${pre}${money}${post ? `/${post.toLowerCase()}` : ""}`;
}

export interface FlyerItem {
  flippId: number;
  name: string;
  storeName: string;
  priceText: string;
  parsed: ParsedFlyerPrice;
  normalized: NormalizedPrice;
  saleStory: string | null;
  validFrom: string | null;
  validTo: string | null;
  imageUrl: string | null;
  pageUrl: string | null;
}

/** Map a raw Flipp item to our shape; null for items without a usable price. */
export function toFlyerItem(raw: RawFlippItem): FlyerItem | null {
  const parsed = parseFlyerPrice(raw);
  const priceText = flyerPriceText(raw);
  if (!parsed || !priceText) return null;
  return {
    flippId: raw.id,
    name: (raw.name ?? "").trim(),
    storeName: (raw.merchant_name ?? "").trim(),
    priceText,
    parsed,
    normalized: normalize(parsed.input),
    saleStory: raw.sale_story ?? null,
    validFrom: raw.valid_from ?? null,
    validTo: raw.valid_to ?? null,
    imageUrl: raw.clean_image_url ?? null,
    pageUrl: raw.page_destination_url ?? null,
  };
}
