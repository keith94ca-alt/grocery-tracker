import Link from "next/link";
import { PhotoButton } from "@/components/PhotoViewer";
import { Ends, HistoryTag, OtherUnit, PriceTag, RegularPrice, StoreIcon, UnitPrice, VerdictPill, printedPrice } from "@/components/ui";
import { packLabel } from "@/core/flyer";
import type { UnitPreference } from "@/core/prices";
import type { SpecialsRow } from "@/server/specials";
import { AddButton } from "./SpecialsClient";

const dealInfo = ({ best }: SpecialsRow) => ({
  storeName: best.storeName,
  storeLogo: best.storeLogo,
  priceText: best.priceText,
  name: best.name,
  saleStory: best.saleStory,
  regularCents: best.regularCents,
  validTo: best.validTo,
  flippUrl: best.flippUrl,
});

/** A deal worth going for: the photo, and its price on a shelf tag. `feature`: the best one, across the page. */
export function DealCard({ row, pref, feature = false }: { row: SpecialsRow; pref: UnitPreference; feature?: boolean }) {
  const { best } = row;
  const printed = printedPrice(best.priceText, best.price);
  const pack = packLabel(best.input, best.multiBuy);
  return (
    <div className={`flex flex-col overflow-hidden rounded-[20px] border border-line bg-card shadow-card ${feature ? "col-span-2" : ""}`}>
      <PhotoButton src={best.imageUrl} info={dealInfo(row)} className={`w-full ${feature ? "aspect-[2/1]" : "aspect-[4/3]"}`}>
        <span className={`absolute top-2.5 left-2.5 ${feature ? "origin-top-left scale-125" : ""}`}>
          <VerdictPill verdict={best.judgement.verdict} delta={best.judgement.delta} />
        </span>
      </PhotoButton>
      <Link href={`/items/${row.productId}`} className={`relative block active:opacity-80 ${feature ? "-mt-5 px-4" : "-mt-3 px-3"}`}>
        <p className="flex flex-wrap items-end gap-x-2">
          <PriceTag price={best.price} pref={pref} size={feature ? "xl" : "md"} />
          <OtherUnit price={best.price} pref={pref} className={feature ? "pb-1 text-[17px]" : "text-[14px]"} />
        </p>
        <p className={`mt-2 line-clamp-2 leading-tight font-bold ${feature ? "text-[22px] tracking-tight" : "text-[16px]"}`}>{row.name}</p>
        <p className="mt-1 flex items-center gap-1.5 text-[14px]">
          <StoreIcon name={best.storeName} logo={best.storeLogo} size={feature ? "sm" : "xs"} />
          <span className="truncate font-semibold">{best.storeName}</span>
        </p>
        <p className="mt-1 text-[13px]">
          <Ends validTo={best.validTo} />
        </p>
        <p className="mt-1 text-[13px] leading-snug text-muted empty:hidden">
          {printed && <span className="font-semibold text-ink">{printed}</span>}
          {pack && <span className="whitespace-nowrap">{printed && " · "}{pack}</span>}
        </p>
        {row.baseline && (
          <p className="mt-0.5 text-[13px] leading-snug text-muted">
            usual <UnitPrice price={row.baseline} pref={pref} />
          </p>
        )}
        {best.regularCents && (
          <p className="mt-0.5 truncate text-[13px]">
            <RegularPrice priceCents={best.input.priceCents} regularCents={best.regularCents} />
          </p>
        )}
        {row.history && (
          <p className="mt-1.5 text-[13px] leading-snug">
            <HistoryTag note={row.history} pref={pref} />
          </p>
        )}
      </Link>
      <div className={`mt-auto flex items-center justify-between gap-2 pt-2.5 pb-3 ${feature ? "px-4" : "px-3"}`}>
        <span className="text-[13px] text-muted">{row.others > 0 ? `+${row.others} more` : ""}</span>
        <AddButton name={row.name} onList={row.onList} />
      </div>
    </div>
  );
}

export function SpecialsItem({ row, pref }: { row: SpecialsRow; pref: UnitPreference }) {
  const { best } = row;
  const printed = printedPrice(best.priceText, best.price);
  return (
    <div className="flex items-start gap-3 border-line p-3 [&:not(:first-child)]:border-t">
      <PhotoButton src={best.imageUrl} info={dealInfo(row)} className="h-[5.25rem] w-[5.25rem] rounded-2xl ring-1 ring-line" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <Link href={`/items/${row.productId}`} className="line-clamp-2 min-w-0 flex-1 text-[17px] leading-tight font-bold">
            {row.name}
          </Link>
          <VerdictPill verdict={best.judgement.verdict} delta={best.judgement.delta} />
        </div>
        <div className="mt-1 flex items-end gap-2">
          <Link href={`/items/${row.productId}`} className="min-w-0 flex-1 text-[13.5px] leading-snug text-muted">
            <p className="text-[17px] text-ink">
              <UnitPrice price={best.price} pref={pref} />
            </p>
            {row.baseline && (
              <p>
                usual <UnitPrice price={row.baseline} pref={pref} />
              </p>
            )}
            <p className="mt-0.5 flex items-center gap-1.5">
              <StoreIcon name={best.storeName} logo={best.storeLogo} size="xs" />
              <span className="truncate font-semibold text-ink">{best.storeName}</span>
              {row.others > 0 && <span className="shrink-0">+{row.others} more</span>}
            </p>
            <p className="flex flex-wrap items-center gap-x-2">
              {printed && <span>flyer {printed}</span>}
              <Ends validTo={best.validTo} />
              <RegularPrice priceCents={best.input.priceCents} regularCents={best.regularCents} />
              <HistoryTag note={row.history} pref={pref} />
            </p>
          </Link>
          <AddButton name={row.name} onList={row.onList} />
        </div>
      </div>
    </div>
  );
}
