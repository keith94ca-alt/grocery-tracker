import "server-only";
import type { ActionResult } from "@/core/action-result";
import { UserError } from "./errors";
import { isNotFound } from "./http";

/** Run a server action body; user-facing errors come back as `{ ok: false, error }`. */
export async function attempt<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    if (isNotFound(e)) return { ok: false, error: "That no longer exists. Refresh and try again." };
    console.error(e);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}
