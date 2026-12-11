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
  merchant_logo?: string | null;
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
    // Multiplier after the size: "290 g (0.64 lb) x 10 pack", "500 mL x 6"
    const rest = name.slice((single.index ?? 0) + single[0].length);
    const after = rest.match(/^\s*(?:\([^)]*\))?\s*[x×]\s*(\d+)\b/i);
    const times = after ? parseInt(after[1]!, 10) : 1;
    if (unit && qty > 0 && times > 0) return { quantity: qty * times, unit };
  }

  // Counts: "12 pk", "6 ct", "24 pack", "12pcs"
  const count = name.match(/(\d+)\s*(?:pk|pack|ct|count|pcs?|pieces)\b/i);
  if (count) {
    const qty = parseInt(count[1]!, 10);
    if (qty > 0) return { quantity: qty, unit: "each" };
  }
  return null;
}

/**
 * A per-weight/volume price stated in post_price_text.
 *  - "LB", "/lb", "/kg", "/100 g", "lb $14.20/kg": current_price is per that unit
 *  - "12.96/KG": the per-kg price is printed here (current_price is per lb), so
 *    use the printed one.
 */
function parsePerUnit(
  postPriceText: string | null | undefined,
): { quantity: number; unit: UnitCode; priceCents?: number } | null {
  if (!postPriceText) return null;
  const text = postPriceText.trim();
  const lead = text.match(/^\/?\s*(?:per\s+)?(\d+(?:\.\d+)?)?\s*([a-z]+\.?)/i);
  if (lead) {
    const unit = parseUnit(lead[2]!);
    if (unit && kindOf(unit) !== "count") {
      const qty = lead[1] ? parseFloat(lead[1]) : 1;
      if (qty > 0) return { quantity: qty, unit };
    }
  }
  const printed = text.match(/^\$?\s*(\d+\.\d{1,2})\s*\/\s*(?:(\d+)\s*)?(kg|lbs?|g|ml|l)\b/i);
  if (printed) {
    const unit = parseUnit(printed[3]!);
    const qty = printed[2] ? parseFloat(printed[2]) : 1;
    if (unit && qty > 0) return { quantity: qty, unit, priceCents: dollarsToCents(parseFloat(printed[1]!)) };
  }
  return null;
}

/** Multi-buy count from pre_price_text: "2/", "2 for", "Buy 2 for", "3 /". */
function parseMultiBuy(prePriceText: string | null | undefined): number | null {
  if (!prePriceText) return null;
  const m = prePriceText.trim().match(/^(?:buy\s+)?(\d+)\s*(?:\/|for)\s*$/i);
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
  if (perUnit) {
    return {
      input: { priceCents: perUnit.priceCents ?? priceCents, quantity: perUnit.quantity, unit: perUnit.unit },
      source: "per-unit",
      sizeKnown: true,
    };
  }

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
  const preText = (raw.pre_price_text ?? "").trim().replace(/\s+/g, " ");
  // "2/$7.00" stays tight; "Scene+ Member Pricing", "Buy 2 for", "from" get a space
  const pre = !preText ? "" : preText.endsWith("/") ? preText : `${preText} `;
  const post = (raw.post_price_text ?? "").trim().replace(/^\//, "").toLowerCase();
  const money = formatCents(dollarsToCents(price));
  if (!post) return `${pre}${money}`;
  // "12.96/kg" is a second price, not a unit
  if (/^\$?\d/.test(post)) return `${pre}${money} (${post.startsWith("$") ? "" : "$"}${post})`;
  const [first = "", ...rest] = post.split(/\s+/);
  const unitLike = parseUnit(first.replace(/,$/, ""));
  if (!unitLike) return `${pre}${money} ${post}`;
  // "lb $14.20/kg": the second price goes in brackets
  const extra = rest.join(" ");
  return extra.startsWith("$") ? `${pre}${money}/${first} (${extra})` : `${pre}${money}/${post}`;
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
  merchantLogo: string | null;
  /** the flyer's "reg" price, in the same terms as the sale price, when it gives one */
  regularCents: number | null;
}

/** Only https URLs are shown (the app is served over https; http images would be blocked). */
function httpsUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  const t = u.trim().replace(/^http:\/\//i, "https://");
  return /^https:\/\/[^\s"'<>]+$/i.test(t) ? t : null;
}

/**
 * The flyer's regular price in the same terms as the sale price. For
 * multi-buys Flipp gives the regular price of one ("2/$3, reg $3.50").
 */
function regularCents(raw: RawFlippItem, parsed: ParsedFlyerPrice): number | null {
  const now = toNumber(raw.current_price);
  let reg = toNumber(raw.original_price);
  if (now === null || reg === null) return null;
  if (parsed.source === "multi-buy") reg *= parsed.input.quantity;
  return reg > now ? dollarsToCents(reg) : null;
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
    imageUrl: httpsUrl(raw.clean_image_url),
    pageUrl: httpsUrl(raw.page_destination_url),
    merchantLogo: httpsUrl(raw.merchant_logo),
    regularCents: regularCents(raw, parsed),
  };
}
