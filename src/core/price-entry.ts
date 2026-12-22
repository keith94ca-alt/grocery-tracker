/**
 * Turning the "log a price" form into a PriceInput. The form follows how a
 * label or receipt states the price, so nobody has to pick a unit first.
 */
import type { PackSize, PriceInput } from "./prices";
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
  /** multi: how many for the price. Ignored in every other mode. */
  count?: string;
}

export type EntryResult = { ok: true; input: PriceInput } | { ok: false; error: string };

/** More than any grocery price; also keeps cents inside the database's integer range. */
export const MAX_PRICE_CENTS = 1_000_000;

/** "$4.49", "4,49", "1,299.00" -> cents; null if not a positive amount. */
export function parseMoney(s: string): number | null {
  let t = s.trim().replace(/^\$/, "").trim();
  t = /^\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return null;
  const cents = Math.round(parseFloat(t) * 100);
  return cents > 0 ? cents : null;
}

const FRACTIONS: Record<string, string> = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3" };

/**
 * A typed amount: "2.905", "2,905", "1/2", "1 1/2". The whole text has to make
 * sense, otherwise null: never a guess from the first few digits.
 * "1,250" is 1250 g or mL (nobody buys 1.25 g) but 1.25 kg, lb or L.
 */
export function parseAmount(s: string | undefined, unit?: UnitCode): number | null {
  if (!s) return null;
  const t = s.replace(/[½¼¾⅓⅔]/g, (c) => ` ${FRACTIONS[c]}`).trim().replace(/\s+/g, " ");
  let n: number;
  const fraction = t.match(/^(?:(\d+) )?(\d+) ?\/ ?(\d+)$/);
  if (fraction) n = Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]);
  else if (/^[1-9]\d{0,2},\d{3}((,\d{3})+(\.\d+)?|\.\d+)$/.test(t)) n = Number(t.replace(/,/g, ""));
  else if (/^[1-9]\d{0,2},\d{3}$/.test(t)) n = Number(t.replace(",", unit === "g" || unit === "mL" || unit === "each" ? "" : "."));
  else if (/^(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) n = Number(t.replace(",", "."));
  else return null;
  return Number.isFinite(n) && n > 0 && n <= 100_000 ? n : null;
}

export const BAD_AMOUNT = "Can't read that amount. Type a number like 2.905 or 1/2.";

/** An optional size field: nothing typed is fine, something unreadable is not. */
export function parseOptionalSize(amount: string, unit: UnitCode): { ok: true; size: PackSize | null } | { ok: false; error: string } {
  if (!amount.trim()) return { ok: true, size: null };
  const quantity = parseAmount(amount, unit);
  return quantity === null ? { ok: false, error: BAD_AMOUNT } : { ok: true, size: { quantity, unit } };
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
  if (priceCents > MAX_PRICE_CENTS) return { ok: false, error: "That price looks too high. Check it." };
  switch (form.mode) {
    case "total": {
      const unit = form.amountUnit;
      const amount = parseAmount(form.amount, unit);
      if (amount === null) return { ok: false, error: form.amount?.trim() ? BAD_AMOUNT : "Enter the weight or volume from the label" };
      if (!unit || kindOf(unit) === "count") return { ok: false, error: "Pick a weight or volume unit" };
      return { ok: true, input: { priceCents, quantity: amount, unit } };
    }
    case "per": {
      const per = form.perUnit ? PER[form.perUnit] : undefined;
      if (!per) return { ok: false, error: "Pick what the price is per" };
      return { ok: true, input: { priceCents, ...per } };
    }
    case "each":
      // One item. A count left over from Multi-buy must never sneak in here.
      return { ok: true, input: { priceCents, quantity: 1, unit: "each" } };
    case "multi": {
      const count = parseAmount(form.count, "each");
      if (count === null || count < 2 || !Number.isInteger(count)) return { ok: false, error: "Enter how many for the price (e.g. 2 for $7)" };
      return { ok: true, input: { priceCents, quantity: count, unit: "each" } };
    }
  }
}

/** Reverse of buildPriceInput, for editing a saved price. */
export function formFromInput(input: PriceInput): EntryForm {
  const price = (input.priceCents / 100).toFixed(2);
  if (input.unit === "each") {
    return input.quantity > 1
      ? { mode: "multi", price, count: String(input.quantity) }
      : { mode: "each", price: (input.priceCents / input.quantity / 100).toFixed(2) };
  }
  const per = (Object.entries(PER) as [PerUnit, { quantity: number; unit: UnitCode }][]).find(
    ([, p]) => p.unit === input.unit && p.quantity === input.quantity,
  );
  if (per) return { mode: "per", price, perUnit: per[0] };
  return { mode: "total", price, amount: String(Number(input.quantity.toFixed(3))), amountUnit: input.unit };
}
