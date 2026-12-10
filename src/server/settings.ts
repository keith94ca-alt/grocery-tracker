import "server-only";
import { db } from "./db";
import type { UnitPreference } from "@/core/prices";
import { DEFAULT_VERDICT_SETTINGS, type VerdictSettings } from "@/core/verdict";

export interface AppSettings {
  unitPref: UnitPreference;
  verdict: VerdictSettings;
}

export async function getSettings(): Promise<AppSettings> {
  const rows = await db.setting.findMany();
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  const windowMonths = Number(get("windowMonths"));
  const sameBand = Number(get("sameBand"));
  return {
    unitPref: get("unitPref") === "imperial" ? "imperial" : "metric",
    verdict: {
      windowMonths: windowMonths > 0 ? windowMonths : DEFAULT_VERDICT_SETTINGS.windowMonths,
      sameBand: sameBand > 0 ? sameBand : DEFAULT_VERDICT_SETTINGS.sameBand,
    },
  };
}

export async function setSetting(key: "unitPref" | "windowMonths" | "sameBand", value: string): Promise<void> {
  await db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
}
