import Link from "next/link";
import { PhotoButton } from "@/components/PhotoViewer";
import { Ends, HistoryTag, RegularPrice, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { packLabel } from "@/core/flyer";
import type { UnitPreference } from "@/core/prices";
import type { SpecialsRow } from "@/server/specials";
import { AddButton } from "./SpecialsClient";

export function DealCard({ row, pref }: { row: SpecialsRow; pref: UnitPreference }) {
  const { best } = row;
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-line bg-card">
      <PhotoButton
        src={best.imageUrl}
        info={{ storeName: best.storeName, storeLogo: best.storeLogo, priceText: best.priceText, name: best.name, saleStory: best.saleStory, regularCents: best.regularCents, validTo: best.validTo, flippUrl: best.flippUrl }}
        className="aspect-[4/3] w-full border-b border-line"
      >
        <span className="absolute top-2 left-2">
          <VerdictPill verdict={best.judgement.verdict} delta={best.judgement.delta} />
        </span>
      </PhotoButton>
      <Link href={`/items/${row.productId}`} className="block px-3 pt-2.5 active:opacity-80">
        <p className="truncate text-[14px] font-semibold">{row.name}</p>
        <p className="mt-1 flex items-center gap-1.5 text-[12px] text-muted">
          <StoreIcon name={best.storeName} logo={best.storeLogo} size="sm" />
          <span className="truncate">{best.storeName}</span>
        </p>
        <p className="mt-1.5 truncate text-[13px] font-semibold">
          {best.priceText}
          {packLabel(best.input, best.multiBuy) && <span className="font-normal text-muted"> · {packLabel(best.input, best.multiBuy)}</span>}
        </p>
        <p className="truncate text-[12px]">
          <UnitPrice price={best.price} pref={pref} />
        </p>
        <p className="truncate text-[11px]">
          <Ends validTo={best.validTo} />
        </p>
        {row.baseline && (
          <p className="truncate text-[11px] text-muted">
            usual <UnitPrice price={row.baseline} pref={pref} />
          </p>
        )}
        {best.regularCents && (
          <p className="truncate text-[11px]">
            <RegularPrice priceCents={best.input.priceCents} regularCents={best.regularCents} />
          </p>
        )}
        {row.history && (
          <p className="mt-1 truncate text-[11px]">
            <HistoryTag note={row.history} pref={pref} />
          </p>
        )}
      </Link>
      <div className="mt-auto flex items-center justify-between px-3 pt-2 pb-3">
        <span className="text-[11px] text-muted">{row.others > 0 ? `+${row.others} more` : ""}</span>
        <AddButton name={row.name} onList={row.onList} />
      </div>
    </div>
  );
}

export function SpecialsItem({ row, pref }: { row: SpecialsRow; pref: UnitPreference }) {
  const { best } = row;
  return (
    <div className="flex min-h-14 items-center gap-3 border-line px-3 py-2.5 [&:not(:first-child)]:border-t">
      <PhotoButton
        src={best.imageUrl}
        info={{ storeName: best.storeName, storeLogo: best.storeLogo, priceText: best.priceText, name: best.name, saleStory: best.saleStory, regularCents: best.regularCents, validTo: best.validTo, flippUrl: best.flippUrl }}
        className="h-14 w-14 rounded-xl ring-1 ring-line"
      />
      <Link href={`/items/${row.productId}`} className="min-w-0 flex-1">
        <p className="truncate font-semibold">{row.name}</p>
        <p className="flex items-center gap-1.5 truncate text-[12px] text-muted">
          <StoreIcon name={best.storeName} logo={best.storeLogo} size="xs" />
          <span className="truncate">
            {best.storeName} · {best.priceText}
            {row.others > 0 && ` · +${row.others} more`}
          </span>
        </p>
        <p className="truncate text-[12px]">
          <UnitPrice price={best.price} pref={pref} />
          {row.baseline && (
            <span className="text-muted">
              {" "}
              vs <UnitPrice price={row.baseline} pref={pref} />
            </span>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 truncate text-[11px]">
          <Ends validTo={best.validTo} />
          <RegularPrice priceCents={best.input.priceCents} regularCents={best.regularCents} />
          <HistoryTag note={row.history} pref={pref} />
        </p>
      </Link>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <VerdictPill verdict={best.judgement.verdict} delta={best.judgement.delta} />
        <AddButton name={row.name} onList={row.onList} />
      </div>
    </div>
  );
}
