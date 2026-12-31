"use client";

import { useMemo, useState } from "react";
import { PhotoButton } from "@/components/PhotoViewer";
import { Ends, INPUT } from "@/components/ui";
import { nameKey } from "@/core/names";
import type { StoreFlyerItem } from "@/server/store-flyer";

const PAGE = 40;

/** Everything in one store's flyer, with a box to find something in it. */
export default function StoreFlyerGrid({ items, storeName, storeLogo }: { items: StoreFlyerItem[]; storeName: string; storeLogo: string | null }) {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const found = useMemo(() => {
    const k = nameKey(q);
    return k ? items.filter((i) => nameKey(i.name).includes(k)) : items;
  }, [items, q]);

  return (
    <>
      <input
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setShown(PAGE);
        }}
        placeholder={`Find in the ${storeName} flyer…`}
        aria-label={`Find in the ${storeName} flyer`}
        enterKeyHint="search"
        autoComplete="off"
        className={`${INPUT} mb-3`}
      />
      {found.length === 0 && <p className="py-6 text-center text-[13px] text-muted">Nothing called &ldquo;{q}&rdquo; in this flyer.</p>}
      <div className="grid grid-cols-2 gap-3">
        {found.slice(0, shown).map((it) => (
          <div key={it.id} data-flyer-item className="flex flex-col overflow-hidden rounded-2xl border border-line bg-card">
            <PhotoButton
              src={it.imageUrl}
              info={{ storeName, storeLogo, priceText: it.priceText ?? "See the flyer", name: it.name, saleStory: it.saleStory, validTo: it.validTo, flippUrl: it.flippUrl }}
              className="aspect-[4/3] w-full border-b border-line"
            >
              {it.discount && (
                <span className="absolute top-2 left-2 rounded-full bg-good px-2 py-0.5 text-[11px] font-bold text-white">−{it.discount}%</span>
              )}
            </PhotoButton>
            <div className="flex flex-1 flex-col px-3 pt-2 pb-2.5">
              <p className="line-clamp-2 text-[13px] leading-snug font-semibold">{it.name}</p>
              <p className="mt-auto pt-1 text-[14px] font-bold">{it.priceText ?? <span className="text-[12px] font-normal text-muted">price in the flyer</span>}</p>
              <p className="truncate text-[11px]">
                {it.saleStory && <span className="text-muted">{it.saleStory} · </span>}
                <Ends validTo={it.validTo} />
              </p>
            </div>
          </div>
        ))}
      </div>
      {found.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE * 2)} className="mt-3 h-11 w-full rounded-xl border border-line bg-card text-[13px] font-semibold active:bg-chip">
          Show more ({found.length - shown} left)
        </button>
      )}
    </>
  );
}
