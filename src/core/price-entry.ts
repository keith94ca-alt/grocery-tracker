/**
 * Turning the "log a price" form into a PriceInput. The form follows how a
 * label or receipt states the price, so nobody has to pick a unit first.
 */
import type { PriceInput } from "./prices";
import { type UnitCode, kindOf } from "./units";

export type EntryMode = "total" | "per" | "each" | "multi";
export type PerUnit = "kg" | "lb" | "100g" | "L" | "100mL";

export const PER_UNITS: { value: PerUnit; label: string }[] = [
  { value: "kg", label: "/kg" },
  { value: "lb", label: "/lb" },
  { value: "100g", label: "/100 g" },
  { value: "L", label: "/L" },
  { value: "100mL", label: "/100 mL" },
];

export const AMOUNT_UNITS: UnitCode[] = ["kg", "g", "lb", "oz", "L", "mL"];

export interface EntryForm {
  mode: EntryMode;
  price: string;
  /** total: how much was bought */
  amount?: string;
  amountUnit?: UnitCode;
  /** per: what the price is per */
  perUnit?: PerUnit;
  /** each: how many (default 1); multi: how many for the price */
  count?: string;
}

export type EntryResult = { ok: true; input: PriceInput } | { ok: false; error: string };

/** "$4.49", "4,49", " 4.49 " -> 449 cents; null if not a positive amount. */
export function parseMoney(s: string): number | null {
  const t = s.trim().replace(/^\$/, "").replace(",", ".").trim();
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return null;
  const cents = Math.round(parseFloat(t) * 100);
  return cents > 0 ? cents : null;
}

export function parseAmount(s: string | undefined): number | null {
  if (!s) return null;
  const n = parseFloat(s.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const PER: Record<PerUnit, { quantity: number; unit: UnitCode }> = {
  kg: { quantity: 1, unit: "kg" },
  lb: { quantity: 1, unit: "lb" },
  "100g": { quantity: 100, unit: "g" },
  L: { quantity: 1, unit: "L" },
  "100mL": { quantity: 100, unit: "mL" },
};

export function buildPriceInput(form: EntryForm): EntryResult {
  const priceCents = parseMoney(form.price);
  if (priceCents === null) return { ok: false, error: "Enter the price" };
  switch (form.mode) {
    case "total": {
      const amount = parseAmount(form.amount);
      const unit = form.amountUnit;
      if (amount === null) return { ok: false, error: "Enter the weight or volume from the label" };
      if (!unit || kindOf(unit) === "count") return { ok: false, error: "Pick a weight or volume unit" };
      return { ok: true, input: { priceCents, quantity: amount, unit } };
    }
    case "per": {
      const per = form.perUnit ? PER[form.perUnit] : undefined;
      if (!per) return { ok: false, error: "Pick what the price is per" };
      return { ok: true, input: { priceCents, ...per } };
    }
    case "each": {
      const count = form.count?.trim() ? parseAmount(form.count) : 1;
      if (count === null) return { ok: false, error: "Enter how many" };
      return { ok: true, input: { priceCents, quantity: count, unit: "each" } };
    }
    case "multi": {
      const count = parseAmount(form.count);
      if (count === null || count < 2) return { ok: false, error: "Enter how many for the price (e.g. 2 for $7)" };
      return { ok: true, input: { priceCents, quantity: count, unit: "each" } };
    }
  }
}

/** Reverse of buildPriceInput, for editing a saved price. */
export function formFromInput(input: PriceInput): EntryForm {
  const price = (input.priceCents / 100).toFixed(2);
  if (input.unit === "each") {
    return input.quantity > 1 ? { mode: "multi", price, count: String(input.quantity) } : { mode: "each", price };
  }
  const per = (Object.entries(PER) as [PerUnit, { quantity: number; unit: UnitCode }][]).find(
    ([, p]) => p.unit === input.unit && p.quantity === input.quantity,
  );
  if (per) return { mode: "per", price, perUnit: per[0] };
  return { mode: "total", price, amount: String(Number(input.quantity.toFixed(3))), amountUnit: input.unit };
}
