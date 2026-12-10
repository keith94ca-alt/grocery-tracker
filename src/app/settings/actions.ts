"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/server/db";
import { setSetting } from "@/server/settings";

export async function setUnitPreference(formData: FormData) {
  const value = formData.get("unitPref") === "imperial" ? "imperial" : "metric";
  await setSetting("unitPref", value);
  revalidatePath("/", "layout");
}

export async function setStoreLocal(formData: FormData) {
  const id = Number(formData.get("storeId"));
  const local = formData.get("local") === "true";
  if (!Number.isInteger(id)) return;
  await db.store.update({ where: { id }, data: { local } });
  revalidatePath("/", "layout");
}
