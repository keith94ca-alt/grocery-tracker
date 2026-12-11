/**
 * Ontario grocery flyers go live Thursday morning and run to Wednesday night.
 * A "flyer week" is identified by its Thursday (YYYY-MM-DD, Toronto time) and
 * starts at 6 AM that day.
 */
import { HOUSEHOLD_TZ } from "./dates";

const FLYER_HOUR = 6;
const THURSDAY = 4;

function torontoParts(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: HOUSEHOLD_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), weekday };
}

function minusDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** Is a flyer item running at `now`? Missing or unreadable dates don't rule it out. */
export function isRunning(validFrom: string | null | undefined, validTo: string | null | undefined, now: Date = new Date()): boolean {
  const t = now.getTime();
  const from = validFrom ? Date.parse(validFrom) : NaN;
  const to = validTo ? Date.parse(validTo) : NaN;
  if (!Number.isNaN(to) && to < t) return false;
  if (!Number.isNaN(from) && from > t) return false;
  return true;
}

/** The Thursday that starts the flyer week `now` falls in. */
export function flyerWeekStart(now: Date = new Date()): string {
  const { date, hour, weekday } = torontoParts(now);
  let back = (weekday - THURSDAY + 7) % 7;
  if (back === 0 && hour < FLYER_HOUR) back = 7;
  return minusDays(date, back);
}
