"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { listStore } from "@/app/list-store";
import { outbox } from "@/app/outbox-store";

const POLL_MS = 15_000;

/**
 * Keeps the list in sync on every page: waiting changes are sent as soon as
 * there's signal, and on the list itself the other phone's changes come in
 * every 15 s while the app is visible.
 */
export default function ListSync() {
  const onList = usePathname() === "/";
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (onList) void listStore.refresh();
      else if (outbox.get().length) void listStore.flush();
    };
    tick();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", tick);
    window.addEventListener("offline", listStore.offline);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", tick);
      window.removeEventListener("offline", listStore.offline);
    };
  }, [onList]);
  return null;
}
