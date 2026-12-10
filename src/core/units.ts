/**
 * Quantities. Every amount is stored in a base unit per kind:
 *   mass   -> grams
 *   volume -> millilitres
 *   count  -> items
 * Prices are compared per canonical unit: per kg, per L, or each.
 */

export type Kind = "mass" | "volume" | "count";

export const UNIT_CODES = ["g", "kg", "lb", "oz", "mL", "L", "each"] as const;
export type UnitCode = (typeof UNIT_CODES)[number];

/** Exact international pound / ounce definitions. */
export const GRAMS_PER_LB = 453.59237;
export const GRAMS_PER_OZ = 28.349523125;

const UNITS: Record<UnitCode, { kind: Kind; base: number }> = {
  g: { kind: "mass", base: 1 },
  kg: { kind: "mass", base: 1000 },
  lb: { kind: "mass", base: GRAMS_PER_LB },
  oz: { kind: "mass", base: GRAMS_PER_OZ },
  mL: { kind: "volume", base: 1 },
  L: { kind: "volume", base: 1000 },
  each: { kind: "count", base: 1 },
};

/** Base amount in one canonical unit: 1 kg = 1000 g, 1 L = 1000 mL, 1 each = 1. */
export const CANONICAL_BASE: Record<Kind, number> = { mass: 1000, volume: 1000, count: 1 };
export const CANONICAL_LABEL: Record<Kind, string> = { mass: "kg", volume: "L", count: "ea" };

export function isUnitCode(u: string): u is UnitCode {
  return (UNIT_CODES as readonly string[]).includes(u);
}

export function kindOf(unit: UnitCode): Kind {
  return UNITS[unit].kind;
}

/** Convert an amount in `unit` to the base unit of its kind (g, mL or items). */
export function toBase(quantity: number, unit: UnitCode): number {
  return quantity * UNITS[unit].base;
}

/** Convert a base amount (g, mL or items) to `unit`. Throws on a kind mismatch. */
export function fromBase(base: number, kind: Kind, unit: UnitCode): number {
  if (UNITS[unit].kind !== kind) throw new Error(`Cannot express ${kind} in ${unit}`);
  return base / UNITS[unit].base;
}

const ALIASES: Record<string, UnitCode> = {
  g: "g", gr: "g", gram: "g", grams: "g", gramme: "g", grammes: "g",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg",
  lb: "lb", lbs: "lb", pound: "lb", pounds: "lb",
  oz: "oz", ounce: "oz", ounces: "oz",
  ml: "mL", millilitre: "mL", millilitres: "mL", milliliter: "mL", milliliters: "mL",
  l: "L", litre: "L", litres: "L", liter: "L", liters: "L", ltr: "L",
  each: "each", ea: "each", "ea.": "each", ct: "each", count: "each", pk: "each", pack: "each",
  item: "each", items: "each", unit: "each", units: "each",
};

/** Parse a free-text unit token ("LB", "lbs", "Kg", "ml", "ea.") into a UnitCode. */
export function parseUnit(token: string): UnitCode | null {
  const t = token.trim().toLowerCase().replace(/^\/+/, "").replace(/^per\s+/, "");
  return ALIASES[t] ?? null;
}
