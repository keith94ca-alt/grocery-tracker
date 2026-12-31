"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Shopping list", icon: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" },
  { href: "/specials", label: "Specials", icon: "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Zm4.5-4.5h.01" },
  { href: "/log", label: "Log price", icon: "M12 5v14M5 12h14", primary: true },
  { href: "/items", label: "Items", icon: "M4 19V9M10 19V5M16 19v-7M22 19H2" },
  { href: "/settings", label: "Settings", icon: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4" },
];

export default function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_rgb(20_48_66/0.5)] print:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {TABS.map((tab) => {
          const active = tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`group flex [font-stretch:80%] h-[4.25rem] flex-col items-center justify-end gap-1 pb-2 text-[13px] whitespace-nowrap ${
                  active ? "font-bold text-brand" : "font-semibold text-muted"
                }`}
              >
                {tab.primary ? (
                  <span
                    className={`-mt-5 flex h-[3.25rem] w-[3.25rem] items-center justify-center rounded-full bg-tag text-ink shadow-lift ring-4 transition-transform group-active:scale-90 ${active ? "ring-brand" : "ring-card"}`}
                  >
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.8} strokeLinecap="round" aria-hidden>
                      <path d={tab.icon} />
                    </svg>
                  </span>
                ) : (
                  <span className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${active ? "bg-brand text-white" : "group-active:bg-chip"}`}>
                    <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d={tab.icon} />
                    </svg>
                  </span>
                )}
                <span>{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
