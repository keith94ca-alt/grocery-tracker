import "server-only";
import { flippItemUrl, flyerPriceText, httpsUrl, type RawFlippItem } from "@/core/flyer";
import { isRunning } from "@/core/flyer-week";
import { logoKey } from "@/core/store-icons";
import { mapLimit } from "./flipp";

/**
 * A store's whole flyer this week, straight from Flipp (the app only keeps the
 * items that match what the household buys). Read on demand, kept an hour.
 */
const FLYERS = "https://backflipp.wishabi.com/flipp/flyers";
const SEARCH = "https://backflipp.wishabi.com/flipp/items/search";
const HOUR = 60 * 60 * 1000;

interface FlippFlyer {
  id: number;
  merchant: string;
  name: string;
  valid_from: string;
  valid_to: string;
  merchant_logo?: string | null;
  categories_csv?: string | null;
}

interface FlippFlyerItem {
  id: number;
  name?: string | null;
  display_type?: number;
  price?: string | null;
  discount?: number | null;
  cutout_image_url?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
}

export interface StoreFlyerItem {
  id: string;
  name: string;
  /** "$3.27/lb" when Flipp's search knows the unit, else "$3.27"; null when the flyer gives no price */
  priceText: string | null;
  /** % off, as Flipp gives it */
  discount: number | null;
  saleStory: string | null;
  imageUrl: string | null;
  validTo: string | null;
  flippUrl: string;
}

export interface StoreFlyer {
  storeName: string;
  logo: string | null;
  flyers: { name: string; validFrom: string; validTo: string }[];
  items: StoreFlyerItem[];
}

const cache = new Map<string, { at: number; value: unknown }>();

async function getJson<T>(url: string): Promise<T> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < HOUR) return hit.value as T;
  let last: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`Flipp responded ${res.status}`);
      const value = (await res.json()) as T;
      cache.set(url, { at: Date.now(), value });
      if (cache.size > 60) cache.delete(cache.keys().next().value!);
      return value;
    } catch (e) {
      last = e;
    }
  }
  throw new Error(`Couldn't reach Flipp: ${String(last)}`);
}

/** Null when the store has no flyer running this week. Throws when Flipp can't be reached. */
export async function getStoreFlyer(storeName: string, postalCode: string, now = new Date()): Promise<StoreFlyer | null> {
  const list = await getJson<{ flyers?: FlippFlyer[] }>(`${FLYERS}?postal_code=${encodeURIComponent(postalCode)}&locale=en-ca`);
  const key = logoKey(storeName);
  const running = (list.flyers ?? []).filter((f) => logoKey(f.merchant) === key && isRunning(f.valid_from, f.valid_to, now));
  // The grocery flyers (Walmart and Costco also run home and fitness ones), the weekly one first.
  const grocery = running.filter((f) => /\bGroceries\b/.test(f.categories_csv ?? ""));
  const flyers = (grocery.length ? grocery : running).sort((a, b) => a.valid_to.localeCompare(b.valid_to));
  if (flyers.length === 0) return null;

  const [pages, search] = await Promise.all([
    mapLimit(flyers, 3, (f) => getJson<{ items?: FlippFlyerItem[] }>(`${FLYERS}/${f.id}?locale=en-ca&postal_code=${encodeURIComponent(postalCode)}`)),
    // The search has the units ("/lb") and sale stories the flyer listing leaves out.
    getJson<{ items?: (RawFlippItem & { merchant_name?: string })[] }>(`${SEARCH}?q=${encodeURIComponent(storeName)}&postal_code=${encodeURIComponent(postalCode)}`).catch(() => ({ items: [] })),
  ]);
  const detail = new Map((search.items ?? []).filter((i) => logoKey(i.merchant_name ?? "") === key).map((i) => [String(i.id), i]));

  const seen = new Set<string>();
  const items: StoreFlyerItem[] = [];
  for (const page of pages) {
    for (const it of page.items ?? []) {
      const id = String(it.id);
      const name = (it.name ?? "").trim();
      // display types other than 1 are banners and ads
      if (it.display_type !== 1 || !name || seen.has(id)) continue;
      seen.add(id);
      const d = detail.get(id);
      const price = Number(it.price);
      items.push({
        id,
        name,
        priceText: d ? flyerPriceText(d) : Number.isFinite(price) && price > 0 ? `$${price.toFixed(2)}` : null,
        discount: typeof it.discount === "number" && it.discount > 0 ? Math.round(it.discount) : null,
        saleStory: d?.sale_story?.trim() || null,
        imageUrl: httpsUrl(it.cutout_image_url),
        validTo: it.valid_to ?? null,
        flippUrl: flippItemUrl(id, name, postalCode),
      });
    }
  }
  return {
    storeName: flyers[0]!.merchant,
    logo: httpsUrl(flyers[0]!.merchant_logo),
    flyers: flyers.map((f) => ({ name: f.name, validFrom: f.valid_from, validTo: f.valid_to })),
    items,
  };
}
