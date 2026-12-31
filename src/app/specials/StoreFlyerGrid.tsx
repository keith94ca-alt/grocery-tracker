"use client";

import { useMemo, useState } from "react";
import { PhotoButton } from "@/components/PhotoViewer";
import { BTN_SECONDARY, Ends, INPUT, SignPrice } from "@/components/ui";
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
      {found.length === 0 && <p className="py-6 text-center text-[15px] text-muted">Nothing called &ldquo;{q}&rdquo; in this flyer.</p>}
      <div className="grid grid-cols-2 gap-3">
        {found.slice(0, shown).map((it) => (
          <div key={it.id} data-flyer-item className="flex flex-col overflow-hidden rounded-[20px] border border-line bg-card shadow-card">
            <PhotoButton
              src={it.imageUrl}
              info={{ storeName, storeLogo, priceText: it.priceText ?? "See the flyer", name: it.name, saleStory: it.saleStory, validTo: it.validTo, flippUrl: it.flippUrl }}
              className="aspect-[4/3] w-full"
            >
              {it.discount && (
                <span className="narrow absolute top-2.5 left-2.5 rounded-lg bg-good px-2 py-0.5 text-[14px] leading-[1.35] font-extrabold text-white">−{it.discount}%</span>
              )}
            </PhotoButton>
            <div className="flex flex-1 flex-col relative -mt-3 px-3 pb-3">
              {it.priceText ? (
                <span className="tag-hole inline-flex max-w-full items-center gap-1.5 self-start rounded-lg bg-tag px-2 pt-0.5 text-[22px] leading-[1.15]">
                  <SignPrice text={it.priceText} className="truncate" />
                </span>
              ) : (
                <span className="self-start rounded-lg bg-chip px-2 py-1 text-[13px] font-semibold text-muted">price in the flyer</span>
              )}
              <p className="mt-1.5 mb-1 line-clamp-2 text-[15px] leading-snug font-bold">{it.name}</p>
              <p className="mt-auto truncate text-[13px]">
                {it.saleStory && <span className="text-muted">{it.saleStory} · </span>}
                <Ends validTo={it.validTo} />
              </p>
            </div>
          </div>
        ))}
      </div>
      {found.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE * 2)} className={`${BTN_SECONDARY} mt-4 w-full`}>
          Show more ({found.length - shown} left)
        </button>
      )}
    </>
  );
}
