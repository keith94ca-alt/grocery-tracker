/**
 * Flyers that aren't on Flipp (Ethnic Supermarket posts one JPG a week).
 * Something outside the app reads the flyer and posts its items; they are
 * stored as ordinary FlyerItems so matching, verdicts and history just work.
 * Their ids start with MANUAL_PREFIX, which keeps them apart from Flipp's.
 */
import { HOUSEHOLD_TZ, isIsoDate } from "./dates";
import type { RawFlippItem } from "./flyer";
import { flyerKey } from "./match";

export const MANUAL_PREFIX = "m:";

export const isManualFlyerItem = (flippId: string | number) => String(flippId).startsWith(MANUAL_PREFIX);

export const MANUAL_UNITS = ["lb", "kg", "ea", "case", "bag", "order"] as const;
export type ManualUnit = (typeof MANUAL_UNITS)[number];

export interface ManualFlyerItem {
  name: string;
  /** dollars, for the whole deal (2/$2.88 -> 2.88 with count 2) */
  price: number;
  /** packages the price is for */
  count: number;
  unit: ManualUnit | null;
  /** the flyer's "Was" price, same terms as price */
  was: number | null;
  /** where the item is on the flyer image: [x0, y0, x1, y1], 0-1000 across and down */
  box: Box | null;
}

export type Box = [number, number, number, number];

/** A box on the 0-1000 grid that has some size; null otherwise. */
export function parseBox(v: unknown): Box | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1000)) return null;
  const [x0, y0, x1, y1] = v as Box;
  return x1 - x0 >= 10 && y1 - y0 >= 10 ? [x0, y0, x1, y1] : null;
}

/** The box with a margin (printed names sit close to the edge), in pixels of a width x height image. */
export function boxPixels(box: Box, width: number, height: number, margin = 0.04) {
  const [x0, y0, x1, y1] = box;
  const mx = (x1 - x0) * margin, my = (y1 - y0) * margin;
  const left = Math.max(0, Math.floor(((x0 - mx) / 1000) * width));
  const top = Math.max(0, Math.floor(((y0 - my) / 1000) * height));
  const right = Math.min(width, Math.ceil(((x1 + mx) / 1000) * width));
  const bottom = Math.min(height, Math.ceil(((y1 + my) / 1000) * height));
  return { left, top, width: right - left, height: bottom - top };
}

export interface ManualFlyer {
  store: string;
  validFrom: string;
  validTo: string;
  /** the flyer image (https) */
  flyerUrl: string;
  items: ManualFlyerItem[];
}

const MAX_ITEMS = 300;
const MAX_DAYS = 14;

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim().replace(/\s+/g, " ") : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Check a posted flyer; every field must make sense or nothing is imported. */
export function parseManualFlyer(body: unknown): { ok: true; flyer: ManualFlyer } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Send a JSON object." };
  const b = body as Record<string, unknown>;
  const store = str(b.store, 60);
  if (!store) return { ok: false, error: "store is required." };
  const validFrom = typeof b.validFrom === "string" && isIsoDate(b.validFrom) ? b.validFrom : null;
  const validTo = typeof b.validTo === "string" && isIsoDate(b.validTo) ? b.validTo : null;
  if (!validFrom || !validTo) return { ok: false, error: "validFrom and validTo must be YYYY-MM-DD dates." };
  const days = (Date.parse(validTo) - Date.parse(validFrom)) / 86_400_000;
  if (days < 0 || days > MAX_DAYS) return { ok: false, error: `The flyer must run 1 to ${MAX_DAYS + 1} days.` };
  const flyerUrl = typeof b.flyerUrl === "string" && /^https:\/\/[^\s"'<>]+$/i.test(b.flyerUrl) ? b.flyerUrl : null;
  if (!flyerUrl) return { ok: false, error: "flyerUrl must be an https URL." };
  if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > MAX_ITEMS) return { ok: false, error: `items must hold 1 to ${MAX_ITEMS} items.` };

  const items: ManualFlyerItem[] = [];
  for (const [i, raw] of b.items.entries()) {
    const it = (raw ?? {}) as Record<string, unknown>;
    const name = str(it.name, 120);
    const price = num(it.price);
    const count = it.count === undefined || it.count === null ? 1 : num(it.count);
    const unit = it.unit === undefined || it.unit === null ? null : (MANUAL_UNITS as readonly unknown[]).includes(it.unit) ? (it.unit as ManualUnit) : undefined;
    const was = it.was === undefined || it.was === null ? null : num(it.was);
    if (!name) return { ok: false, error: `items[${i}]: name is required.` };
    if (price === null || price <= 0 || price >= 10_000) return { ok: false, error: `items[${i}] (${name}): price must be a number of dollars.` };
    if (count === null || !Number.isInteger(count) || count < 1 || count > 20) return { ok: false, error: `items[${i}] (${name}): count must be 1 to 20.` };
    if (unit === undefined) return { ok: false, error: `items[${i}] (${name}): unit must be one of ${MANUAL_UNITS.join(", ")} or null.` };
    if (was !== null && !(was > 0)) return { ok: false, error: `items[${i}] (${name}): was must be a positive number or null.` };
    const box = it.box === undefined || it.box === null ? null : parseBox(it.box);
    if (box === null && it.box !== undefined && it.box !== null) return { ok: false, error: `items[${i}] (${name}): box must be [x0, y0, x1, y1] on a 0-1000 grid.` };
    items.push({ name, price, count, unit, was, box });
  }
  return { ok: true, flyer: { store, validFrom, validTo, flyerUrl, items } };
}

/** "-05:00" (or "-04:00" in summer) for a date in Toronto. */
export function torontoOffset(date: string): string {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: HOUSEHOLD_TZ, timeZoneName: "longOffset" })
    .formatToParts(new Date(`${date}T12:00:00Z`))
    .find((p) => p.type === "timeZoneName")?.value;
  const m = name?.match(/GMT([+-]\d{2}:\d{2})/);
  return m ? m[1]! : "-05:00";
}

/** Start and end of the flyer as instants, the way Flipp gives them. */
export function flyerTimes(validFrom: string, validTo: string) {
  return { from: `${validFrom}T00:00:00${torontoOffset(validFrom)}`, to: `${validTo}T23:59:59${torontoOffset(validTo)}` };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * The flyer's items in Flipp's shape, so the Flipp parser reads the prices
 * and sizes exactly as it does for every other store. Ids are stable for the
 * same item in the same flyer, so a second import updates instead of adding.
 */
export function manualRawItems(f: ManualFlyer): RawFlippItem[] {
  const { from, to } = flyerTimes(f.validFrom, f.validTo);
  const used = new Map<string, number>();
  return f.items.map((it) => {
    const base = `${MANUAL_PREFIX}${slug(f.store)}:${f.validFrom}:${flyerKey(it.name) || slug(it.name)}`;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return {
      id: n === 1 ? base : `${base}#${n}`,
      name: it.name,
      current_price: it.price,
      original_price: it.was,
      pre_price_text: it.count > 1 ? `${it.count}/` : null,
      // per-weight prices say so; "case", "bag" and "order" are printed as words; "ea" needs nothing
      post_price_text: it.unit === "lb" || it.unit === "kg" ? `/${it.unit}` : it.unit && it.unit !== "ea" ? it.unit : null,
      sale_story: null,
      merchant_name: f.store,
      merchant_logo: null,
      valid_from: from,
      valid_to: to,
      clean_image_url: null,
      page_destination_url: f.flyerUrl,
    };
  });
}
