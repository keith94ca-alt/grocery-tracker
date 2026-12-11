/**
 * Is this week's special actually special? Compared with the best flyer price
 * for the same item in earlier weeks.
 */
import type { NormalizedPrice } from "./prices";

export interface PastBest {
  weekStart: string; // YYYY-MM-DD (Thursday)
  storeName: string;
  price: NormalizedPrice;
}

export type HistoryNote =
  | { kind: "lowest"; weeks: number }
  | { kind: "wasLower"; than: PastBest }
  | null;

/** Within this much of the lowest still counts as "the lowest" (rounding, 1 cent/lb differences). */
const TOLERANCE = 0.02;

function weeksBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / (7 * 86_400_000));
}

/**
 * "Lowest flyer price in 6 weeks" when nothing in earlier weeks beat it,
 * otherwise the lowest earlier price. Null when there's no earlier week to
 * compare with (or nothing priced the same way).
 */
export function historyNote(current: NormalizedPrice | null, past: PastBest[], currentWeek: string): HistoryNote {
  if (!current) return null;
  const comparable = past.filter((p) => p.price.kind === current.kind && p.weekStart < currentWeek);
  if (comparable.length === 0) return null;
  const lowest = comparable.reduce((a, b) => (b.price.centsPerCanonical < a.price.centsPerCanonical ? b : a));
  if (current.centsPerCanonical <= lowest.price.centsPerCanonical * (1 + TOLERANCE)) {
    const earliest = comparable.reduce((a, b) => (b.weekStart < a.weekStart ? b : a)).weekStart;
    return { kind: "lowest", weeks: weeksBetween(earliest, currentWeek) + 1 };
  }
  return { kind: "wasLower", than: lowest };
}

/** Whole-percent saving off the flyer's regular price: 899 reg 1299 -> 31. Null if not a saving. */
export function percentOff(priceCents: number, regularCents: number | null | undefined): number | null {
  if (!regularCents || regularCents <= priceCents) return null;
  const pct = Math.round((1 - priceCents / regularCents) * 100);
  return pct > 0 ? pct : null;
}
