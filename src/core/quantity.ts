/**
 * How much of something to buy. On the list an amount is either a number of
 * packages ("2") or a weight or volume ("1.5 kg"); "not set" is kept apart
 * from 1, so meat can suggest what was bought last time.
 */
import { cleanName } from "./names";
import { parseAmount } from "./price-entry";
import { type Kind, type UnitCode, kindOf, parseUnit } from "./units";

export interface Amount {
  quantity: number;
  /** "each" = packages */
  unit: UnitCode;
}

export const MAX_PACKAGES = 99;
export const MAX_BASE = 100_000; // 100 kg or 100 L

export function isAmount(a: { quantity: unknown; unit: unknown }): a is Amount {
  if (typeof a.quantity !== "number" || !Number.isFinite(a.quantity) || a.quantity <= 0 || typeof a.unit !== "string") return false;
  const unit = parseUnit(a.unit);
  if (unit !== a.unit) return false;
  return unit === "each" ? Number.isInteger(a.quantity) && a.quantity <= MAX_PACKAGES : a.quantity <= MAX_BASE;
}

/** Words after a number that make it part of the name: "12 grain bread", "3 cheese blend", "2 ply". */
const NAME_NUMBERS = /^(grain|cheese|ply|bean|layer|minute|percent|star|pc|pack|pk|ct|x\b)/i;
const W = String.raw`(\d+(?:[.,]\d+)?|\d+\/\d+)\s*(kg|g|lbs?|ml|l)`;

/**
 * "2 milk", "milk x2", "1.5 kg chicken thighs" -> the item and how much.
 * A name that is already an item is never taken apart ("7 up").
 */
export function parseListEntry(text: string, isKnown: (name: string) => boolean): { name: string; amount: Amount | null } {
  const name = cleanName(text);
  const whole = { name, amount: null };
  if (isKnown(name)) return whole;

  const packages = (n: string, rest: string) => {
    const quantity = Number(n);
    return quantity >= 1 && quantity <= MAX_PACKAGES && rest ? { name: rest, amount: { quantity, unit: "each" as const } } : null;
  };
  const weight = (n: string, u: string, rest: string) => {
    const unit = parseUnit(u);
    const quantity = unit ? parseAmount(n, unit) : null;
    return unit && quantity && rest ? { name: rest, amount: { quantity, unit } } : null;
  };

  let m = name.match(new RegExp(String.raw`^${W}\s+(?:of\s+)?(\D.*)$`, "i"));
  if (m) return weight(m[1]!, m[2]!, m[3]!) ?? whole;
  // At the end it could be the pack size of a new item ("Butter 454 g"), so only for things we know.
  m = name.match(new RegExp(String.raw`^(.*\D)\s+${W}$`, "i"));
  if (m && isKnown(m[1]!.trim())) return weight(m[2]!, m[3]!, m[1]!.trim()) ?? whole;
  m = name.match(/^(\d{1,2})\s*[x×]\s*(\D.*)$/i) ?? name.match(/^(\d{1,2})\s+(\D.*)$/);
  if (m && (isKnown(m[2]!) || (Number(m[1]) <= 12 && !NAME_NUMBERS.test(m[2]!)))) return packages(m[1]!, m[2]!) ?? whole;
  m = name.match(/^(.*\S)\s*[x×]\s*(\d{1,2})$/i);
  if (m && /[\s\d]/.test(name[m[1]!.length]!) ) return packages(m[2]!, m[1]!) ?? whole;
  return whole;
}

/** "2", "1.5 kg" */
export function formatAmount(a: Amount): string {
  const n = Number(a.quantity.toFixed(3));
  return a.unit === "each" ? String(n) : `${n} ${a.unit}`;
}

/** The next amount when − or + is tapped. */
export function stepAmount(a: Amount | null, direction: 1 | -1, kind: Kind, imperial: boolean): Amount {
  if (kind === "mass" && (!a || kindOf(a.unit) === "mass")) {
    const unit: UnitCode = a?.unit ?? (imperial ? "lb" : "kg");
    const step = unit === "g" ? 100 : unit === "kg" ? 0.5 : unit === "lb" ? 1 : 4;
    if (!a) return { quantity: imperial ? 2 : 1, unit };
    // Land on whole steps: 2.905 kg -> 3 or 2.5
    const steps = a.quantity / step;
    const next = direction > 0 ? Math.floor(steps + 1e-6) + 1 : Math.ceil(steps - 1e-6) - 1;
    return { quantity: Number((Math.max(1, next) * step).toFixed(3)), unit };
  }
  if (a && a.unit !== "each") {
    const step = a.unit === "mL" ? 250 : 0.5;
    return { quantity: Math.max(step, Number((a.quantity + direction * step).toFixed(3))), unit: a.unit };
  }
  return { quantity: Math.min(MAX_PACKAGES, Math.max(1, (a?.quantity ?? 1) + direction)), unit: "each" };
}
