import "server-only";
import { db } from "./db";
import type { UnitPreference } from "@/core/prices";
import { DEFAULT_VERDICT_SETTINGS, type VerdictSettings } from "@/core/verdict";

export interface AppSettings {
  unitPref: UnitPreference;
  verdict: VerdictSettings;
  postalCode: string;
  /** Flipp merchants to include; null = grocery chains by default. */
  flyerStores: string[] | null;
}

export const DEFAULT_POSTAL_CODE = (process.env.FLIPP_POSTAL_CODE || "L7L7J5").toUpperCase().replace(/\s+/g, "");

type Key = "unitPref" | "windowMonths" | "sameBand" | "postalCode" | "flyerStores" | "flyerParser";

export async function getSettings(): Promise<AppSettings> {
  const rows = await db.setting.findMany();
  const get = (k: Key) => rows.find((r) => r.key === k)?.value;
  const windowMonths = Number(get("windowMonths"));
  const sameBand = Number(get("sameBand"));
  let flyerStores: string[] | null = null;
  try {
    const parsed = JSON.parse(get("flyerStores") ?? "null");
    if (Array.isArray(parsed)) flyerStores = parsed.filter((s): s is string => typeof s === "string");
  } catch {
    flyerStores = null;
  }
  return {
    unitPref: get("unitPref") === "imperial" ? "imperial" : "metric",
    verdict: {
      windowMonths: Number.isInteger(windowMonths) && windowMonths > 0 ? windowMonths : DEFAULT_VERDICT_SETTINGS.windowMonths,
      sameBand: sameBand > 0 && sameBand < 1 ? sameBand : DEFAULT_VERDICT_SETTINGS.sameBand,
    },
    postalCode: get("postalCode") || DEFAULT_POSTAL_CODE,
    flyerStores,
  };
}

export async function getSetting(key: Key): Promise<string | null> {
  return (await db.setting.findUnique({ where: { key } }))?.value ?? null;
}

export async function setSetting(key: Key, value: string | null): Promise<void> {
  if (value === null) {
    await db.setting.deleteMany({ where: { key } });
    return;
  }
  await db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

/** Canadian postal code "L7L 7J5" -> "L7L7J5", or null if it isn't one. */
export function normalizePostalCode(s: string): string | null {
  const t = s.toUpperCase().replace(/\s+/g, "");
  // Letters Canada Post never uses (and W and Z never come first)
  return /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/.test(t) ? t : null;
}
