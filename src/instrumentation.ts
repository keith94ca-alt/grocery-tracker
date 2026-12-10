export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.FLYER_SCHEDULER === "off") return;
  try {
    const { startFlyerScheduler } = await import("./server/scheduler");
    startFlyerScheduler();
  } catch (e) {
    console.warn("[flyers] scheduler not started:", String(e));
  }
}
