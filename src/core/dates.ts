/**
 * Calendar dates are stored as "YYYY-MM-DD" strings in the household's time
 * zone, never as UTC timestamps. v1 stored the date picker's value as UTC
 * midnight, which showed as the previous day in Toronto.
 */

export const HOUSEHOLD_TZ = "America/Toronto";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s: string): boolean {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The calendar date of `instant` in `tz` as YYYY-MM-DD. */
export function localDate(instant: Date = new Date(), tz: string = HOUSEHOLD_TZ): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** Shift a YYYY-MM-DD date by whole months, clamping to the month's last day. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

/**
 * Turn a v1 timestamp into the date the person meant.
 * v1's Add form sent "YYYY-MM-DD", saved as exactly midnight UTC; that date is
 * what was picked. Anything else (e.g. "logged from shopping list" used the
 * current time) is converted to the household's local date.
 */
export function v1TimestampToDate(value: Date): string {
  const isUtcMidnight =
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0;
  return isUtcMidnight ? value.toISOString().slice(0, 10) : localDate(value);
}

/** "Mar 12" (adds the year when it isn't the current one). */
export function formatDate(date: string, today: string = localDate()): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const base = `${months[m - 1]} ${d}`;
  return today.slice(0, 4) === String(y) ? base : `${base}, ${y}`;
}

/**
 * The past date someone most likely meant when the date box says a future
 * one. The box starts on today, so:
 * - only the day changed ("29" on Jan 1, 2027 gives Jan 29, 2027): last month's, Dec 29, 2026;
 * - the month changed too (Dec 29, 2027): the same date last year, Dec 29, 2026.
 * Null when it's not in the future, or when even that is still ahead.
 */
export function meantPastDate(date: string, today: string = localDate()): string | null {
  if (!isIsoDate(date) || date <= today) return null;
  const sameMonth = date.slice(0, 7) === today.slice(0, 7);
  const back = addMonths(date, sameMonth ? -1 : -12);
  return back <= today ? back : null;
}

/**
 * How long a flyer price lasts, for the label next to it: days left when it
 * ends within the week, otherwise the date. Null when unknown.
 */
export function specialEnds(validTo: string | null | undefined, today: string = localDate()): string | null {
  if (!validTo || !isIsoDate(validTo.slice(0, 10))) return null;
  const end = validTo.slice(0, 10);
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days < 0) return "ended";
  if (days === 0) return "last day";
  if (days === 1) return "1 day left";
  if (days <= 6) return `${days} days left`;
  return `until ${formatDate(end, end)}`; // no year: flyers only run a few weeks
}
