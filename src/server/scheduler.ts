import "server-only";
import { maybeRefreshFlyers } from "./flyers";
import { maybeSendWeeklyDigest } from "./push";

const EVERY_MS = 15 * 60 * 1000;

const g = globalThis as unknown as { __flyerScheduler?: ReturnType<typeof setInterval> };

/**
 * Fetch each week's flyers soon after they go live (Thursday 6 AM Toronto)
 * without anyone opening the app: every 15 minutes, run whatever searches the
 * current flyer week is still missing. Weeks already fetched cost one query.
 * Once the week's fetch is complete, the "Thursday deals" digest goes out
 * (once per phone per week; see server/push.ts).
 */
export function startFlyerScheduler() {
  if (g.__flyerScheduler) return;
  const tick = () =>
    maybeRefreshFlyers(0)
      .then(() => maybeSendWeeklyDigest())
      .catch((e) => console.warn("[push]", String(e)));
  setTimeout(tick, 30_000);
  g.__flyerScheduler = setInterval(tick, EVERY_MS);
  console.log("[flyers] scheduler started (every 15 min)");
}
