/**
 * Reports and item insights, worked out from what was paid and the saved
 * weekly flyers. Pure functions: the server gathers the rows.
 *
 * Unit prices here are cents per kg / L / item in the product's own kind.
 */
import { addMonths } from "./dates";
import type { PriceInput } from "./prices";
import { statedPerUnit } from "./trip";

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY);
export function plusDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * What a logged price cost in total: the amount handed over when logged off
 * the list, else the price itself when it was for a pack or a weighed pack
 * ("$26.72 for 3.474 kg"). Null for a shelf rate with no amount ("$7.69/kg").
 */
export function spendOf(input: PriceInput, tripCents: number | null): number | null {
  if (tripCents !== null && tripCents > 0) return tripCents;
  return statedPerUnit(input) ? null : input.priceCents;
}

export interface Purchase {
  productId: number;
  name: string;
  category: string;
  storeName: string;
  paidOn: string;
  isSale: boolean;
  local: boolean;
  /** null: a shelf rate with no amount, so it can't be added up */
  spendCents: number | null;
  /** in the product's kind; null when it couldn't be converted */
  unitCents: number | null;
}

// ---------- spending ----------

export const monthOf = (date: string) => date.slice(0, 7);

/** The last `n` months as "YYYY-MM", oldest first, ending with today's month. */
export function lastMonths(today: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => monthOf(addMonths(`${monthOf(today)}-01`, i - n + 1)));
}

export function spendByMonth(purchases: Purchase[], months: string[]): { month: string; cents: number }[] {
  const by = new Map(months.map((m) => [m, 0]));
  for (const p of purchases) if (p.spendCents !== null && by.has(monthOf(p.paidOn))) by.set(monthOf(p.paidOn), by.get(monthOf(p.paidOn))! + p.spendCents);
  return months.map((month) => ({ month, cents: by.get(month)! }));
}

/** Spending grouped by store, category or item, biggest first. */
export function spendBy(purchases: Purchase[], key: (p: Purchase) => string): { key: string; cents: number; count: number }[] {
  const by = new Map<string, { cents: number; count: number }>();
  for (const p of purchases) {
    if (p.spendCents === null) continue;
    const k = key(p);
    const cur = by.get(k) ?? { cents: 0, count: 0 };
    by.set(k, { cents: cur.cents + p.spendCents, count: cur.count + 1 });
  }
  return [...by.entries()].map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.cents - a.cents || a.key.localeCompare(b.key));
}

/**
 * Saved by buying on special: each sale price against the usual price at the
 * time, for the amount bought. Only sales cheaper than the usual count.
 */
export function specialSavings(purchases: Purchase[], usualOf: (productId: number) => number | null): { cents: number; count: number } {
  let cents = 0;
  let count = 0;
  for (const p of purchases) {
    const usual = usualOf(p.productId);
    if (!p.isSale || p.spendCents === null || p.unitCents === null || usual === null || p.unitCents >= usual) continue;
    cents += p.spendCents * (usual / p.unitCents - 1);
    count++;
  }
  return { cents: Math.round(cents), count };
}

// ---------- prices over time ----------

export interface PricePoint {
  date: string;
  unitCents: number;
  /** set where prices from different stores mustn't be mixed */
  storeName?: string;
}

/** Price change from the earliest regular prices to the latest (at least two months apart), at one store. */
function trendOf(regular: PricePoint[]): { pct: number; since: string } | null {
  if (regular.length < 2) return null;
  const s = [...regular].sort((a, b) => a.date.localeCompare(b.date));
  const first = s[0]!.date;
  const last = s[s.length - 1]!.date;
  if (days(first, last) < 60) return null;
  const early = median(s.filter((p) => days(first, p.date) <= 30).map((p) => p.unitCents));
  const late = median(s.filter((p) => days(p.date, last) <= 30).map((p) => p.unitCents));
  return { pct: late / early - 1, since: first };
}

/**
 * How the price moved, like for like: Costco against Costco, never Costco
 * against Metro. Uses the store with the most prices that shows a trend.
 */
export function priceTrend(regular: PricePoint[]): { pct: number; since: string; storeName?: string } | null {
  const by = new Map<string, PricePoint[]>();
  for (const p of regular) by.set(p.storeName ?? "", [...(by.get(p.storeName ?? "") ?? []), p]);
  for (const [store, points] of [...by.entries()].sort((a, b) => b[1].length - a[1].length)) {
    const tr = trendOf(points);
    if (tr) return store ? { ...tr, storeName: store } : tr;
  }
  return null;
}

/** Median regular price within `window` days either side of `around`, or null. */
function priceAround(points: PricePoint[], around: string, window: number): number | null {
  const near = points.filter((p) => Math.abs(days(p.date, around)) <= window).map((p) => p.unitCents);
  return near.length ? median(near) : null;
}

/**
 * "Your inflation": the same things you buy, priced now against `monthsBack`
 * months ago. Each item counts by what you spend on it. Null until at least
 * two items have a regular price in both periods.
 */
export function basketChange(
  items: { productId: number; regular: PricePoint[]; weight: number }[],
  today: string,
  monthsBack: number,
): { pct: number; items: number } | null {
  const then = addMonths(today, -monthsBack);
  let sum = 0;
  let total = 0;
  let n = 0;
  for (const it of items) {
    const by = new Map<string, PricePoint[]>();
    for (const p of it.regular) by.set(p.storeName ?? "", [...(by.get(p.storeName ?? "") ?? []), p]);
    for (const points of [...by.values()].sort((a, b) => b.length - a.length)) {
      const recent = points.filter((p) => days(p.date, today) <= 120 && p.date <= today);
      if (!recent.length) continue;
      const before = priceAround(points, then, 45);
      if (before === null) continue;
      const now = median(recent.map((p) => p.unitCents));
      const w = Math.max(it.weight, 1);
      sum += (now / before) * w;
      total += w;
      n++;
      break;
    }
  }
  return n >= 2 ? { pct: sum / total - 1, items: n } : null;
}

// ---------- habits ----------

/** How often something is bought: from at least three shopping days. */
export function buyingRhythm(dates: string[], today: string): { everyDays: number; last: string; due: string; overdue: boolean } | null {
  const d = [...new Set(dates)].sort();
  if (d.length < 3) return null;
  const gaps = d.slice(1).map((x, i) => days(d[i]!, x));
  const every = Math.max(1, Math.round(median(gaps)));
  const last = d[d.length - 1]!;
  const due = plusDays(last, every);
  return { everyDays: every, last, due, overdue: due <= today };
}

/** Cheapest store on average for regular local prices, when there are at least two to compare. */
export function cheapestStore(regular: (PricePoint & { storeName: string })[]): { storeName: string; pct: number; vs: string } | null {
  const by = new Map<string, number[]>();
  for (const p of regular) by.set(p.storeName, [...(by.get(p.storeName) ?? []), p.unitCents]);
  if (by.size < 2) return null;
  const avg = [...by.entries()].map(([storeName, xs]) => ({ storeName, avg: median(xs) })).sort((a, b) => a.avg - b.avg);
  const [best, next] = avg as [(typeof avg)[0], (typeof avg)[0]];
  const pct = 1 - best.avg / next.avg;
  return pct >= 0.02 ? { storeName: best.storeName, pct, vs: next.storeName } : null;
}

export interface FlyerWeekPoint extends PricePoint {
  storeName: string;
}

/**
 * Flyer patterns: how often it's on special, where, and how often it hits
 * its low price (within 5% of the lowest seen). `weeks`: every week the app
 * read flyers, so a week without it counts as "not on special".
 */
export function saleRhythm(found: FlyerWeekPoint[], weeks: string[]) {
  if (weeks.length < 4) return null;
  const counts = new Map<string, number>();
  for (const f of found) counts.set(f.storeName, (counts.get(f.storeName) ?? 0) + 1);
  const usualStore = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const low = found.length ? Math.min(...found.map((f) => f.unitCents)) : null;
  const lows = low === null ? [] : found.filter((f) => f.unitCents <= low * 1.05).sort((a, b) => a.date.localeCompare(b.date));
  const gaps = lows.slice(1).map((x, i) => days(lows[i]!.date, x.date) / 7);
  return {
    onSpecial: found.length,
    weeks: weeks.length,
    usualStore,
    low: lows.length ? lows[lows.length - 1]! : null,
    /** weeks between low prices; null until it has happened three times */
    lowEveryWeeks: lows.length >= 3 ? Math.max(1, Math.round(median(gaps))) : null,
  };
}
