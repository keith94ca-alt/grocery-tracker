"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { goBack, pageLabel, previousPage, recordVisit, subscribe } from "./nav-history";

/** "‹ Items": back to where you came from, or `fallback` when the app was opened on this page. */
export default function BackLink({ fallback }: { fallback: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const prev = useSyncExternalStore(
    subscribe,
    () => previousPage(pathname),
    () => null,
  );
  const to = prev ?? fallback;
  return (
    <a
      href={to}
      onClick={(e) => {
        e.preventDefault();
        goBack(router, fallback);
      }}
      className="-my-2 -ml-1 mb-1 inline-flex min-h-11 items-center gap-0.5 pl-1 pr-3 text-[14px] font-semibold text-ink active:opacity-60 print:hidden"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m15 5-7 7 7 7" />
      </svg>
      {pageLabel(to)}
    </a>
  );
}

/** Keeps the list of visited pages (in the layout). */
export function NavTracker() {
  const pathname = usePathname();
  useEffect(() => recordVisit(pathname), [pathname]);
  return null;
}
