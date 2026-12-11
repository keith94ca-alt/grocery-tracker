import type { ListOp } from "@/core/list-outbox";

/**
 * The list's waiting changes, kept in localStorage so they survive closing the
 * app with no signal. Read through useSyncExternalStore (the server render
 * always sees an empty queue, so hydration matches).
 */
const KEY = "gt-list-outbox-v1";
const EMPTY: ListOp[] = [];
let cache: ListOp[] | null = null;
const listeners = new Set<() => void>();

function read(): ListOp[] {
  if (cache === null) {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      cache = Array.isArray(parsed) ? (parsed as ListOp[]) : [];
    } catch {
      cache = [];
    }
  }
  return cache;
}

export const outbox = {
  get: read,
  getServer: () => EMPTY,
  set(next: ListOp[]) {
    cache = next;
    try {
      if (next.length) localStorage.setItem(KEY, JSON.stringify(next));
      else localStorage.removeItem(KEY);
    } catch {
      // storage full or blocked: the queue still lives for this visit
    }
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) {
        cache = null;
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
};
