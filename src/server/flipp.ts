import "server-only";
import type { RawFlippItem } from "@/core/flyer";

const FLIPP_SEARCH = "https://backflipp.wishabi.com/flipp/items/search";
const RETRIES = 2;
const BACKOFF_MS = 600;

export class FlippError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One Flipp search. Throws FlippError after retries so a failure is never mistaken for "no results". */
export async function searchFlipp(query: string, postalCode: string): Promise<RawFlippItem[]> {
  const url = `${FLIPP_SEARCH}?q=${encodeURIComponent(query)}&postal_code=${encodeURIComponent(postalCode)}`;
  let last: unknown = null;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    if (attempt > 0) await sleep(BACKOFF_MS * 2 ** (attempt - 1));
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36" },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        last = new Error(`Flipp responded ${res.status}`);
        if (res.status === 429 || res.status >= 500) continue;
        break;
      }
      const body = (await res.json()) as { items?: RawFlippItem[] };
      return Array.isArray(body.items) ? body.items : [];
    } catch (e) {
      last = e;
    }
  }
  throw new FlippError(`Flipp search "${query}" failed: ${String(last)}`);
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
