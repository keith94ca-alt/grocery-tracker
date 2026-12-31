"use client";

/**
 * Which app pages this tab has been through, so "‹ Back" can go back to where
 * you came from (like the phone's back button) and fall back to a sensible
 * page when the app was opened straight on this one. Pages are tracked by
 * path only: typing a search or moving through a receipt isn't a new page.
 */
const KEY = "nav-pages";
const REPLACING = "nav-replacing";
const EVENT = "nav-pages";

function read(): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** The page list after arriving at `path`. */
function arrive(pages: string[], path: string): string[] {
  const s = [...pages];
  let replacing: string | null = null;
  try {
    replacing = sessionStorage.getItem(REPLACING);
  } catch {}
  if (s[s.length - 1] === path) return s;
  if (replacing === path && s.length) s[s.length - 1] = path;
  else if (s[s.length - 2] === path) s.pop(); // went back
  else s.push(path);
  return s.slice(-30);
}

export function recordVisit(path: string) {
  try {
    const s = arrive(read(), path);
    sessionStorage.setItem(KEY, JSON.stringify(s));
    sessionStorage.removeItem(REPLACING);
    window.dispatchEvent(new Event(EVENT));
  } catch {}
}

/** The app page before `current`, or null when this is the first one. */
export function previousPage(current: string): string | null {
  const s = arrive(read(), current);
  return s.length >= 2 ? s[s.length - 2]! : null;
}

export function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

type Router = { back(): void; replace(href: string): void };

/** Go to `href` in place of this page: the phone's back button then skips this one. */
export function replaceTo(router: Router, href: string) {
  try {
    sessionStorage.setItem(REPLACING, new URL(href, location.href).pathname);
  } catch {}
  router.replace(href);
}

/** Back to the page before this one; `fallback` when the app was opened here. */
export function goBack(router: Router, fallback: string) {
  if (previousPage(location.pathname)) router.back();
  else replaceTo(router, fallback);
}

export function pageLabel(path: string): string {
  if (path === "/") return "Shopping list";
  if (path === "/items") return "Items";
  if (path === "/specials") return "Specials";
  if (path === "/log") return "Log price";
  if (path === "/trips") return "Trips";
  if (path === "/reports") return "Reports";
  if (path === "/settings") return "Settings";
  return "Back";
}
