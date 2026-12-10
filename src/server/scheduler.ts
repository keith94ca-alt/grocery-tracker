import "server-only";
import { maybeRefreshFlyers } from "./flyers";

const EVERY_MS = 15 * 60 * 1000;

const g = globalThis as unknown as { __flyerScheduler?: ReturnType<typeof setInterval> };

/**
 * Fetch each week's flyers soon after they go live (Thursday 6 AM Toronto)
 * without anyone opening the app: every 15 minutes, run whatever searches the
 * current flyer week is still missing. Weeks already fetched cost one query.
 */
export function startFlyerScheduler() {
  if (g.__flyerScheduler) return;
  setTimeout(() => maybeRefreshFlyers(0), 30_000);
  g.__flyerScheduler = setInterval(() => maybeRefreshFlyers(0), EVERY_MS);
  console.log("[flyers] scheduler started (every 15 min)");
}
