"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { INPUT } from "@/components/ui";

/** Filters the server-rendered item rows by name without a round trip. */
export default function ItemsFilter({ children }: { children: React.ReactNode }) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const needle = q.trim().toLowerCase();
    for (const section of root.querySelectorAll("section")) {
      let shown = 0;
      for (const row of section.querySelectorAll<HTMLElement>(".data-item")) {
        const name = row.querySelector<HTMLElement>("[data-name]")?.dataset.name ?? "";
        const hit = !needle || name.includes(needle);
        row.style.display = hit ? "" : "none";
        if (hit) shown++;
      }
      section.style.display = shown ? "" : "none";
    }
  }, [q]);
  return (
    <>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an item…" aria-label="Find an item" className={`${INPUT} mb-2`} />
      {q.trim() ? (
        <Link href={`/specials?q=${encodeURIComponent(q.trim())}`} className="mb-4 block text-[13px] font-semibold text-ink underline underline-offset-2">
          Search this week&apos;s flyers for &ldquo;{q.trim()}&rdquo; →
        </Link>
      ) : (
        <div className="mb-4" />
      )}
      <div ref={ref}>{children}</div>
    </>
  );
}
