"use client";

import { useEffect } from "react";

/**
 * Registers /sw.js. For now it only clears v1's old caches; offline support
 * arrives in a later phase. Phones that installed v1 pick this up automatically.
 */
export default function RegisterServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
