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
import { parseUnit, toBase, type UnitCode, kindOf } from "./units";

/** Bump when parsing changes, so this week's stored items are fetched and read again. */
export const FLYER_PARSER_VERSION = 2;

/** The subset of Flipp's item JSON we use. */
export interface RawFlippItem {
  /** Flipp's number; a string for flyers posted by hand (core/manual-flyer) */
  id: number | string;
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
const N = String.raw`((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)`;
const toN = (s: string) => parseFloat(s.replace(/,/g, ""));

/** Sizes this close are the same pack said twice ("290 g (0.64 lb)"). */
const SAME_SIZE = 0.03;
/** Variants this close still compare fairly ("4x95/100 g"). */
const SAME_VARIANT = 0.1;
const close = (a: number, b: number, within: number) => Math.abs(a - b) <= within * Math.max(a, b);

/**
 * Size stated in a product name, e.g. "454 g", "2 kg", "12 x 355 mL", "4x95/100 g".
 * Null whenever the name doesn't pin down ONE size: a wrong size makes a wrong
 * "cheapest", so an unknown size is always the better answer.
 */
export function parseSizeFromName(name: string): { quantity: number; unit: UnitCode } | null {
  // "UP TO 1.575 KG" is the biggest pack, not the pack.
  if (new RegExp(String.raw`\b(?:up to|at least|min\.?|minimum|approx\.?|avg\.?|average)\s*${N}\s*${SIZE_UNIT}\b`, "i").test(name)) return null;
  // Ranges, with the unit on one end or both: "350-454 g", "65G-375G", "2.15 L to 3.4 L".
  if (new RegExp(String.raw`${N}\s*${SIZE_UNIT}?\s*(?:-|–|\bto\b)\s*${N}\s*${SIZE_UNIT}\b`, "i").test(name)) return null;

  // Every size in the name: "12 x 355 mL", "290 g (0.64 lb) x 10 pack", "355 mL x 12", "454 g".
  const sizes: { quantity: number; unit: UnitCode; kind: string; base: number }[] = [];
  const re = new RegExp(
    String.raw`(?<![\d.,])(?:(\d+)\s*[x×]\s*)?${N}\s*(?:/\s*(\d+(?:\.\d+)?)\s*)?${SIZE_UNIT}\b(?:\s*(?:\([^)]*\))?\s*[x×]\s*(\d+)\b)?`,
    "gi",
  );
  for (const m of name.matchAll(re)) {
    const unit = parseUnit(m[4]!);
    const each = toN(m[2]!);
    if (!unit || !(each > 0)) continue;
    if (m[3] && !close(each, parseFloat(m[3]), SAME_VARIANT)) return null; // "156/198 g"
    const times = (m[1] ? parseInt(m[1], 10) : 1) * (m[5] ? parseInt(m[5], 10) : 1);
    if (!(times > 0)) continue;
    sizes.push({ quantity: each * times, unit, kind: kindOf(unit), base: toBase(each * times, unit) });
  }
  const [first, ...others] = sizes;
  if (first) {
    // "WHIPPED CREAM (225g) or EGG NOG (1L)": different things at one price.
    if (others.some((o) => o.kind !== first.kind || !close(o.base, first.base, SAME_SIZE))) return null;
    return { quantity: first.quantity, unit: first.unit };
  }

  // Counts: "12 pk", "6 ct", "24 pack", "12pcs"
  const count = name.match(/(\d+)\s*(?:pk|pack|ct|count|pcs?|pieces)\b/i);
  if (count) {
    const qty = parseInt(count[1]!, 10);
    if (qty > 0) return { quantity: qty, unit: "each" };
  }
  return null;
}

/** A pack size printed before the price: "4 kg" in "4 kg $34.98/each". It's the pack, whatever the name says. */
function parsePackBeforePrice(prePriceText: string | null | undefined): { quantity: number; unit: UnitCode } | null {
  const m = prePriceText?.trim().match(new RegExp(String.raw`^${N}\s*${SIZE_UNIT}$`, "i"));
  const unit = m ? parseUnit(m[2]!) : null;
  return m && unit && toN(m[1]!) > 0 ? { quantity: toN(m[1]!), unit } : null;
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

  const size = parsePackBeforePrice(raw.pre_price_text) ?? parseSizeFromName(raw.name ?? "");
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

/** A wholesale case (18 kg of wings): a real price, but not one to send a two-person household to. */
export function isBulkPack(input: PriceInput, multiBuy = 1): boolean {
  const kind = kindOf(input.unit);
  const pack = toBase(input.quantity, input.unit) / Math.max(1, multiBuy);
  return (kind === "mass" && pack > 10_000) || (kind === "volume" && pack > 20_000);
}

/** "18.14 kg", "2 × 454 g": the size behind a flyer price, or null when the price already says it (per lb, each). */
export function packLabel(input: PriceInput, multiBuy = 1): string | null {
  if (input.unit === "each" || (input.quantity === 1 && input.unit !== "L") || (input.unit === "g" && input.quantity === 100)) return null;
  const one = Number((input.quantity / Math.max(1, multiBuy)).toFixed(3));
  return `${multiBuy > 1 ? `${multiBuy} × ` : ""}${one} ${input.unit}`;
}

export interface FlyerItem {
  flippId: number | string;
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
  /** how many packages the price is for: 2 for "2/$7", else 1 */
  multiBuy: number;
}

/** Only https URLs are shown (the app is served over https; http images would be blocked). */
export function httpsUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  const t = u.trim().replace(/^http:\/\//i, "https://");
  return /^https:\/\/[^\s"'<>]+$/i.test(t) ? t : null;
}

/** A flyer's "reg" price more than this many times the deal is a data error, not a discount. */
const MAX_REGULAR_TIMES = 4;

/**
 * The flyer's regular price in the same terms as the sale price. For a
 * multi-buy, some stores give Flipp the regular price of one and others of the
 * whole deal, so it's only used when the flyer itself says which it is.
 */
function regularCents(raw: RawFlippItem, count: number): number | null {
  const now = toNumber(raw.current_price);
  const stated = toNumber(raw.original_price);
  if (now === null || stated === null) return null;
  let reg: number | null = stated;
  if (count > 1) {
    reg = null;
    const story = raw.sale_story?.match(/save\s+(\d+)\s*%/i);
    const single = `${raw.post_price_text ?? ""} ${raw.pre_price_text ?? ""}`.match(/\$\s*(\d+\.\d{2})\s*(?:ea\b|each\b)/i);
    if (stated <= now) reg = stated * count; // less than the deal: can only be the price of one
    else if (story) reg = [stated, stated * count].find((r) => Math.abs((1 - now / r) * 100 - Number(story[1])) <= 2) ?? null;
    else if (single) reg = [stated, stated * count].find((r) => close(r, Number(single[1]) * count, 0.02)) ?? null;
  }
  return reg !== null && reg > now && reg <= now * MAX_REGULAR_TIMES ? dollarsToCents(reg) : null;
}

/** Map a raw Flipp item to our shape; null for items without a usable price. */
export function toFlyerItem(raw: RawFlippItem): FlyerItem | null {
  const parsed = parseFlyerPrice(raw);
  const priceText = flyerPriceText(raw);
  if (!parsed || !priceText) return null;
  const multiBuy = parsed.source === "multi-buy" ? (parseMultiBuy(raw.pre_price_text) ?? 1) : 1;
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
    regularCents: regularCents(raw, multiBuy),
    multiBuy,
  };
}

/** Where a deal's "open" button goes: the item on Flipp, or the flyer itself for a store Flipp doesn't carry. */
export function dealUrl(flippId: string | number, name: string, postalCode: string, pageUrl: string | null): string {
  return String(flippId).startsWith("m:") && pageUrl ? pageUrl : flippItemUrl(flippId, name, postalCode);
}

/** The item on flipp.com; on a phone with the Flipp app it opens in the app. */
export function flippItemUrl(flippId: string | number, name: string, postalCode: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `https://flipp.com/en-ca/item/${encodeURIComponent(String(flippId))}${slug ? `-${slug}` : ""}?postal_code=${encodeURIComponent(postalCode)}`;
}
