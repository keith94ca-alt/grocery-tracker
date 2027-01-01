import "server-only";
import { toFlyerItem } from "@/core/flyer";
import { flyerWeekStart, isRunning } from "@/core/flyer-week";
import { MANUAL_PREFIX, type ManualFlyer, flyerTimes, manualRawItems } from "@/core/manual-flyer";
import { logoKey } from "@/core/store-icons";
import { db } from "./db";
import { cutFlyerPhotos } from "./flyer-photos";
import { currentWeek, invalidateStoreLogos, saveFlyerItems } from "./flyers";
import { locked } from "./lock";
import { getSettings, setSetting } from "./settings";
import type { StoreFlyer } from "./store-flyer";

export interface ManualImportResult {
  store: string;
  weekStart: string;
  validFrom: string;
  validTo: string;
  saved: number;
  /** items the flyer parser couldn't price (none expected) */
  skipped: string[];
  removed: number;
  /** the store was added to the saved flyer-store selection */
  storeAdded: boolean;
  /** items saved with a photo cut from the flyer */
  photos: number;
  photoError: string | null;
}

/**
 * Store a hand-read flyer in the flyer week it starts in. Posting the same
 * flyer again replaces its items (ids are stable, dropped items are removed).
 */
export async function importManualFlyer(f: ManualFlyer): Promise<ManualImportResult> {
  // Downloading and cutting can take a while: do it before taking the write lock.
  const photos = await cutFlyerPhotos(f.flyerUrl, f.items.map((it) => it.box));
  return locked(async () => {
    const settings = await getSettings();
    const weekStart = flyerWeekStart(new Date(flyerTimes(f.validFrom, f.validFrom).from.replace("T00:00:00", "T12:00:00")));
    const week = await db.flyerWeek.upsert({
      where: { weekStart_postalCode: { weekStart, postalCode: settings.postalCode } },
      update: {},
      create: { weekStart, postalCode: settings.postalCode },
    });
    const raw = manualRawItems(f);
    const parsed = raw.map((r) => ({ r, item: toFlyerItem(r) }));
    const items = parsed.flatMap((p, i) => (p.item ? [{ ...p.item, imageUrl: photos.urls[i] ?? null }] : []));
    const skipped = parsed.filter((p) => !p.item).map((p) => p.r.name ?? "");
    await saveFlyerItems(week.id, items);
    const keep = items.map((i) => String(i.flippId));
    const { count: removed } = await db.flyerItem.deleteMany({
      where: { weekId: week.id, storeName: f.store, flippId: { startsWith: MANUAL_PREFIX, notIn: keep } },
    });
    // A saved store selection would hide a store it has never seen.
    const storeAdded = settings.flyerStores !== null && !settings.flyerStores.some((s) => logoKey(s) === logoKey(f.store));
    if (storeAdded) await setSetting("flyerStores", JSON.stringify([...settings.flyerStores!, f.store]));
    invalidateStoreLogos();
    const photoCount = items.filter((i) => i.imageUrl).length;
    return { store: f.store, weekStart, validFrom: f.validFrom, validTo: f.validTo, saved: items.length, skipped, removed, storeAdded, photos: photoCount, photoError: photos.error };
  });
}

/** Hand-posted flyers in the current and next flyer weeks, for the poster to see what's already in. */
export async function manualFlyerStatus() {
  const week = await currentWeek();
  const rows = await db.flyerItem.findMany({
    where: { flippId: { startsWith: MANUAL_PREFIX }, week: { postalCode: week.postalCode, weekStart: { gte: week.weekStart } } },
    select: { storeName: true, validFrom: true, validTo: true, pageUrl: true, readAt: true, week: { select: { weekStart: true } } },
  });
  const flyers = new Map<string, { store: string; weekStart: string; validFrom: string | null; validTo: string | null; flyerUrl: string | null; items: number; readAt: Date | null }>();
  for (const r of rows) {
    const key = `${r.storeName}|${r.validFrom}|${r.pageUrl}`;
    const f = flyers.get(key) ?? { store: r.storeName, weekStart: r.week.weekStart, validFrom: r.validFrom, validTo: r.validTo, flyerUrl: r.pageUrl, items: 0, readAt: r.readAt };
    f.items++;
    flyers.set(key, f);
  }
  return { currentWeek: week.weekStart, flyers: [...flyers.values()] };
}

/** A hand-posted store's whole flyer this week, in the shape of a Flipp one. Null if it has none. */
export async function getManualStoreFlyer(storeName: string, now = new Date()): Promise<(StoreFlyer & { flyerUrl: string | null }) | null> {
  const week = await currentWeek();
  const key = logoKey(storeName);
  const rows = (
    await db.flyerItem.findMany({ where: { weekId: week.id, flippId: { startsWith: MANUAL_PREFIX } }, orderBy: { id: "asc" } })
  ).filter((r) => logoKey(r.storeName) === key && isRunning(r.validFrom, r.validTo, now));
  if (rows.length === 0) return null;
  const first = rows[0]!;
  return {
    storeName: first.storeName,
    logo: null,
    flyers: [{ name: first.storeName, validFrom: first.validFrom ?? "", validTo: first.validTo ?? "" }],
    flyerUrl: first.pageUrl,
    items: rows.map((r) => ({
      id: r.flippId,
      name: r.name,
      priceText: r.priceText,
      discount: r.regularCents && r.regularCents > r.priceCents ? Math.round((1 - r.priceCents / r.regularCents) * 100) : null,
      saleStory: null,
      imageUrl: r.imageUrl,
      validTo: r.validTo,
      flippUrl: r.pageUrl ?? "",
    })),
  };
}
