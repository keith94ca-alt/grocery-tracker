import type { ActionResult } from "@/core/action-result";

/**
 * Call a server action from a button or form. With no signal the call itself
 * throws, which used to take the whole page (and what was typed) down with it;
 * here it becomes a normal error message.
 */
export async function callAction<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    console.warn("[action]", String(e));
    const offline = !navigator.onLine || e instanceof TypeError;
    return {
      ok: false,
      error: offline
        ? "No signal, so this isn't saved yet. Nothing you typed is lost: try again in a moment."
        : "Couldn't reach the app, so this may not be saved. Try again; if it keeps happening, reload the page.",
    };
  }
}
