/**
 * Prices. A price is always "paid `priceCents` for `quantity` of `unit`", which
 * covers every way a label, flyer or receipt states it:
 *   $4.49/lb              -> { 449, 1, "lb" }
 *   $21.47 for 2.905 kg   -> { 2147, 2.905, "kg" }
 *   $0.95 / 100 g         -> { 95, 100, "g" }
 *   2/$7                  -> { 700, 2, "each" }
 *   $5.99 for 454 g       -> { 599, 454, "g" }
 * It is normalized to cents per canonical unit (per kg, per L, each) for comparison.
 */
import {
  CANONICAL_BASE,
  GRAMS_PER_LB,
  type Kind,
  type UnitCode,
  kindOf,
  parseUnit,
  toBase,
} from "./units";

export interface PriceInput {
  priceCents: number;
  quantity: number;
  unit: UnitCode;
}

export interface NormalizedPrice {
  kind: Kind;
  /** Cents per kg (mass), per L (volume) or per item (count). Not rounded. */
  centsPerCanonical: number;
}

export interface PackSize {
  quantity: number;
  unit: UnitCode;
}

export type UnitPreference = "metric" | "imperial";

export function dollarsToCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function formatCents(cents: number): string {
  const rounded = Math.round(cents);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}$${(Math.abs(rounded) / 100).toFixed(2)}`;
}

export function normalize(p: PriceInput): NormalizedPrice {
  if (!(p.quantity > 0)) throw new Error("Quantity must be positive");
  if (!(p.priceCents >= 0)) throw new Error("Price must not be negative");
  const kind = kindOf(p.unit);
  const canonicalUnits = toBase(p.quantity, p.unit) / CANONICAL_BASE[kind];
  return { kind, centsPerCanonical: p.priceCents / canonicalUnits };
}

/**
 * Bring a price into `target` kind so it can be compared. A per-item price
 * becomes per kg / per L when the pack size is known ("$5.79 each" + "454 g"
 * -> $12.75/kg). Returns null when the two cannot be related.
 */
export function toKind(
  price: NormalizedPrice,
  target: Kind,
  packSize?: PackSize | null,
): NormalizedPrice | null {
  if (price.kind === target) return price;
  if (!packSize || !(packSize.quantity > 0)) return null;
  const packKind = kindOf(packSize.unit);
  const packCanonical = toBase(packSize.quantity, packSize.unit) / CANONICAL_BASE[packKind];
  if (price.kind === "count" && packKind === target) {
    // cents per item / canonical units per item
    return { kind: target, centsPerCanonical: price.centsPerCanonical / packCanonical };
  }
  if (target === "count" && packKind === price.kind) {
    return { kind: "count", centsPerCanonical: price.centsPerCanonical * packCanonical };
  }
  return null;
}

export interface FormattedUnitPrice {
  /** e.g. "$9.90/kg" (or "$4.49/lb" with the imperial preference) */
  primary: string;
  /** e.g. "$4.49/lb"; null where no second unit is useful (volume, count) */
  secondary: string | null;
}

export function formatUnitPrice(
  price: NormalizedPrice,
  pref: UnitPreference = "metric",
): FormattedUnitPrice {
  const c = price.centsPerCanonical;
  switch (price.kind) {
    case "mass": {
      const perKg = `${formatCents(c)}/kg`;
      const perLb = `${formatCents((c * GRAMS_PER_LB) / 1000)}/lb`;
      return pref === "imperial"
        ? { primary: perLb, secondary: perKg }
        : { primary: perKg, secondary: perLb };
    }
    case "volume":
      return { primary: `${formatCents(c)}/L`, secondary: null };
    case "count":
      return { primary: `${formatCents(c)} ea`, secondary: null };
  }
}

/** "$9.90/kg ($4.49/lb)" */
export function formatUnitPriceInline(price: NormalizedPrice, pref: UnitPreference = "metric"): string {
  const f = formatUnitPrice(price, pref);
  return f.secondary ? `${f.primary} (${f.secondary})` : f.primary;
}

/** Describe the price as it was stated: "$4.49/lb", "$21.47 for 2.905 kg", "2 for $7.00". */
export function describeInput(p: PriceInput): string {
  const money = formatCents(p.priceCents);
  const qty = Number(p.quantity.toFixed(3)).toString();
  if (p.quantity === 1) return p.unit === "each" ? `${money} each` : `${money}/${p.unit}`;
  if (p.unit === "each") return `${qty} for ${money}`;
  return `${money} for ${qty} ${p.unit}`;
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`([a-zA-Z]+\.?)`;

/**
 * Parse price text the way people write it or flyers print it.
 * Returns null when it can't be read with confidence.
 */
export function parsePriceText(text: string): PriceInput | null {
  const t = text.trim().replace(/\s+/g, " ");
  const num = (s: string) => parseFloat(s.replace(",", "."));

  // "2/$7", "2 / $7.00", "2 for $7"
  let m = t.match(new RegExp(String.raw`^(\d+)\s*(?:/|for)\s*\$?\s*${NUM}$`, "i"));
  if (m) {
    const count = parseInt(m[1]!, 10);
    if (count > 0) return { priceCents: dollarsToCents(num(m[2]!)), quantity: count, unit: "each" };
  }

  // "$0.95/100 g", "$4.49/lb", "4.49 per kg", "$3.49 ea"
  m = t.match(new RegExp(String.raw`^\$?\s*${NUM}\s*(?:/|per|\s)\s*${NUM}?\s*${UNIT}$`, "i"));
  if (m) {
    const unit = parseUnit(m[3]!);
    if (unit) {
      const qty = m[2] ? num(m[2]) : 1;
      if (qty > 0) return { priceCents: dollarsToCents(num(m[1]!)), quantity: qty, unit };
    }
  }

  // "$21.47 for 2.905 kg"
  m = t.match(new RegExp(String.raw`^\$?\s*${NUM}\s+for\s+${NUM}\s*${UNIT}$`, "i"));
  if (m) {
    const unit = parseUnit(m[3]!);
    const qty = num(m[2]!);
    if (unit && qty > 0) return { priceCents: dollarsToCents(num(m[1]!)), quantity: qty, unit };
  }

  // "$5.99" -> one item
  m = t.match(new RegExp(String.raw`^\$?\s*${NUM}$`));
  if (m) return { priceCents: dollarsToCents(num(m[1]!)), quantity: 1, unit: "each" };

  return null;
}
