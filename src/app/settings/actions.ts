"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/core/action-result";
import { attempt } from "@/server/action";
import { UserError } from "@/server/errors";
import { refreshFlyers } from "@/server/flyers";
import { normalizePostalCode, setSetting } from "@/server/settings";
import { deleteStore, mergeStores, renameStore, setStoreLocal } from "@/server/stores";

const refreshAll = () => revalidatePath("/", "layout");

export async function setUnitPreference(formData: FormData) {
  const value = formData.get("unitPref") === "imperial" ? "imperial" : "metric";
  await setSetting("unitPref", value);
  refreshAll();
}

export async function setStoreLocalAction(id: number, local: boolean): Promise<ActionResult> {
  return attempt(async () => {
    await setStoreLocal(storeId(id), local === true);
    refreshAll();
    return undefined;
  });
}

export async function setVerdictSettingsAction(windowMonths: number, sameBand: number): Promise<ActionResult> {
  return attempt(async () => {
    const months = Number(windowMonths);
    const band = Number(sameBand);
    if (!Number.isInteger(months) || months < 1 || months > 24) throw new UserError("Pick how many months");
    if (!(band >= 0.01 && band <= 0.25)) throw new UserError("Pick a percentage");
    await setSetting("windowMonths", String(months));
    await setSetting("sameBand", String(band));
    refreshAll();
    return undefined;
  });
}

export async function setPostalCodeAction(postal: string): Promise<ActionResult> {
  return attempt(async () => {
    const code = normalizePostalCode(String(postal ?? ""));
    if (!code) throw new UserError("That isn't a Canadian postal code (e.g. L7L 7J5)");
    await setSetting("postalCode", code);
    // Don't wait for it: the pages show that it's running.
    refreshFlyers().catch((e) => console.warn("[flyers]", String(e)));
    refreshAll();
    return undefined;
  });
}

export async function setFlyerStoresAction(stores: string[] | null): Promise<ActionResult> {
  return attempt(async () => {
    const clean = stores === null ? null : stores.filter((s) => typeof s === "string").map((s) => s.slice(0, 120));
    if (clean?.length === 0) throw new UserError("Pick at least one store");
    await setSetting("flyerStores", clean === null ? null : JSON.stringify(clean));
    refreshAll();
    return undefined;
  });
}

export async function refreshFlyersAction(force: boolean): Promise<ActionResult<{ items: number; failed: number }>> {
  return attempt(async () => {
    const r = await refreshFlyers({ force: force === true });
    refreshAll();
    return { items: r.items, failed: r.failed };
  });
}

function storeId(v: unknown): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v <= 0) throw new UserError("Bad store");
  return v;
}

export async function renameStoreAction(id: number, name: string): Promise<ActionResult> {
  return attempt(async () => {
    await renameStore(storeId(id), String(name ?? "").slice(0, 120));
    refreshAll();
    return undefined;
  });
}

export async function mergeStoresAction(fromId: number, intoId: number): Promise<ActionResult> {
  return attempt(async () => {
    await mergeStores(storeId(fromId), storeId(intoId));
    refreshAll();
    return undefined;
  });
}

export async function deleteStoreAction(id: number): Promise<ActionResult> {
  return attempt(async () => {
    await deleteStore(storeId(id));
    refreshAll();
    return undefined;
  });
}
