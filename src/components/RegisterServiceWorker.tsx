"use client";

import { useEffect } from "react";

/** Registers /sw.js (offline copies of the list and prices; also clears v1's old caches). */
export default function RegisterServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}
