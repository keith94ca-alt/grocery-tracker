"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BAR_INPUT, Empty, BRAND_BAR } from "@/components/ui";
import { nameKey } from "@/core/names";

/** Filters the server-rendered item rows by name without a round trip. Kept in the URL, so Back brings it back. */
export default function ItemsFilter({ names, scan, children }: { names: string[]; scan?: React.ReactNode; children: React.ReactNode }) {
  const [q, setQ] = useState(useSearchParams().get("q") ?? "");
  const ref = useRef<HTMLDivElement>(null);
  const needle = nameKey(q);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    for (const section of root.querySelectorAll("section")) {
      let shown = 0;
      for (const row of section.querySelectorAll<HTMLElement>(".data-item")) {
        const hit = !needle || (row.querySelector<HTMLElement>("[data-name]")?.dataset.name ?? "").includes(needle);
        row.style.display = hit ? "" : "none";
        if (hit) shown++;
      }
      section.style.display = shown ? "" : "none";
    }
  }, [needle, children]);
  const typed = q.trim();
  return (
    <>
      <div className={`${BRAND_BAR} flex gap-2`}>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            const v = e.target.value.trim();
            window.history.replaceState(null, "", v ? `/items?q=${encodeURIComponent(v)}` : "/items");
          }}
          placeholder="Find an item…"
          aria-label="Find an item"
          className={BAR_INPUT}
        />
        {scan}
      </div>
      {typed ? (
        <Link href={`/specials?q=${encodeURIComponent(typed)}`} className="-mt-2 mb-3 flex min-h-11 items-center text-[15px] font-semibold text-brand underline underline-offset-4">
          Search this week&apos;s flyers for &ldquo;{typed}&rdquo; →
        </Link>
      ) : null}
      {needle && !names.some((n) => n.includes(needle)) && <Empty>None of your items match &ldquo;{typed}&rdquo;.</Empty>}
      <div ref={ref}>{children}</div>
    </>
  );
}
