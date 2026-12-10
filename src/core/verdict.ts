/**
 * "Is this a good price?" The answer is always relative to what the household
 * actually paid.
 *
 * Baseline: the lowest REGULAR (not sale) price paid at a LOCAL store within the
 * last `windowMonths` months. If nothing was paid in that window, the most
 * recent older regular local price is used and flagged `stale` so the UI can
 * say so. Prices paid elsewhere (e.g. while visiting Kitchener) are kept as a
 * record and judged against the baseline, but never become the baseline,
 * because you can't shop there.
 */
import { type NormalizedPrice, type PackSize, toKind } from "./prices";
import type { Kind } from "./units";
import { addMonths } from "./dates";

export type Verdict = "good" | "same" | "skip" | "unknown" | "new";

export interface PaidPrice extends NormalizedPrice {
  storeName: string;
  paidOn: string; // YYYY-MM-DD
  isSale: boolean;
  local: boolean;
}

export interface VerdictSettings {
  windowMonths: number;
  /** Fractional band treated as "about the same", e.g. 0.05 = ±5%. */
  sameBand: number;
}

export const DEFAULT_VERDICT_SETTINGS: VerdictSettings = { windowMonths: 6, sameBand: 0.05 };

export interface Baseline extends NormalizedPrice {
  storeName: string;
  paidOn: string;
  /** True when no price was paid inside the window and an older one is used. */
  stale: boolean;
}

/**
 * Lowest regular local price in the window, expressed in `kind`. Prices in a
 * different kind count only when the pack size lets them be converted.
 */
export function findBaseline(
  paid: PaidPrice[],
  kind: Kind,
  today: string,
  settings: VerdictSettings = DEFAULT_VERDICT_SETTINGS,
  packSize?: PackSize | null,
): Baseline | null {
  const since = addMonths(today, -settings.windowMonths);
  let best: Baseline | null = null;
  let latestOld: Baseline | null = null;
  for (const p of paid) {
    if (p.isSale || !p.local || p.paidOn > today) continue;
    const converted = toKind(p, kind, packSize);
    if (!converted) continue;
    const candidate = { ...converted, storeName: p.storeName, paidOn: p.paidOn };
    if (p.paidOn >= since) {
      if (!best || candidate.centsPerCanonical < best.centsPerCanonical) best = { ...candidate, stale: false };
    } else if (
      !latestOld ||
      p.paidOn > latestOld.paidOn ||
      (p.paidOn === latestOld.paidOn && candidate.centsPerCanonical < latestOld.centsPerCanonical)
    ) {
      latestOld = { ...candidate, stale: true };
    }
  }
  return best ?? latestOld;
}

export interface Judgement {
  verdict: Verdict;
  /** candidate / baseline - 1. Negative means cheaper. Null when not comparable. */
  delta: number | null;
  baseline: Baseline | null;
}

export function judge(
  candidate: NormalizedPrice,
  baseline: Baseline | null,
  settings: VerdictSettings = DEFAULT_VERDICT_SETTINGS,
  packSize?: PackSize | null,
): Judgement {
  if (!baseline) return { verdict: "new", delta: null, baseline: null };
  const comparable = toKind(candidate, baseline.kind, packSize);
  if (!comparable || baseline.centsPerCanonical <= 0) {
    return { verdict: "unknown", delta: null, baseline };
  }
  const delta = comparable.centsPerCanonical / baseline.centsPerCanonical - 1;
  // Round to avoid float noise putting an exact band edge on the wrong side.
  const d = Math.round(delta * 1e6) / 1e6;
  const verdict: Verdict = d <= -settings.sameBand ? "good" : d >= settings.sameBand ? "skip" : "same";
  return { verdict, delta, baseline };
}

/** "−48%", "+34%", "±0%" */
export function formatDelta(delta: number): string {
  const pct = Math.round(delta * 100);
  if (pct === 0) return "±0%";
  return pct < 0 ? `−${Math.abs(pct)}%` : `+${pct}%`;
}
