import Link from "next/link";
import { Card, DealPhoto, Empty, PageHeader, Section, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { formatDate } from "@/core/dates";
import type { UnitPreference } from "@/core/prices";
import { getSettings } from "@/server/settings";
import { type SpecialsRow, getSpecialsView } from "@/server/specials";
import { AddButton, RefreshButton } from "./SpecialsClient";

export default async function SpecialsPage() {
  const settings = await getSettings();
  const { good, other, status } = await getSpecialsView(settings);
  const pref = settings.unitPref;

  return (
    <>
      <PageHeader eyebrow={`Week of ${formatDate(status.weekStart)}`} title="Specials" />
      <p className="mb-4 text-[12px] leading-snug text-muted">
        This week&apos;s Flipp flyers near {status.postalCode.slice(0, 3)} {status.postalCode.slice(3)} for the things you
        buy, compared with what you usually pay. {status.items} flyer items from {status.included.length} stores.
        {status.failedSearches > 0 && ` ${status.failedSearches} searches failed and will be retried.`}
      </p>

      <Section title={`Cheaper than usual · ${good.length}`} aside={<RefreshButton />}>
        {good.length === 0 ? (
          <Empty>{status.searches === 0 ? "Fetching this week's flyers… check back in a minute." : "Nothing you buy is cheaper than usual this week."}</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {good.map((r) => (
              <DealCard key={r.productId} row={r} pref={pref} />
            ))}
          </div>
        )}
      </Section>

      {other.length > 0 && (
        <Section title={`Also in the flyers · ${other.length}`}>
          <Card>
            {other.map((r) => (
              <SpecialsItem key={r.productId} row={r} pref={pref} />
            ))}
          </Card>
          <p className="mt-2 text-[12px] leading-snug text-muted">
            ≈ is about what you usually pay, + is more. ? means the flyer gives no size to compare; open the item to add
            one. New means you haven&apos;t logged a regular price yet.
          </p>
        </Section>
      )}
    </>
  );
}

function DealCard({ row, pref }: { row: SpecialsRow; pref: UnitPreference }) {
  const { best } = row;
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-line bg-card">
      <Link href={`/items/${row.productId}`} className="block active:opacity-80">
        <DealPhoto src={best.imageUrl} className="aspect-[4/3] w-full border-b border-line">
          <span className="absolute top-2 left-2">
            <VerdictPill verdict={best.judgement.verdict} delta={best.judgement.delta} />
          </span>
        </DealPhoto>
        <div className="px-3 pt-2.5">
          <p className="truncate text-[14px] font-semibold">{row.name}</p>
          <p className="mt-1 flex items-center gap-1.5 text-[12px] text-muted">
            <StoreIcon name={best.storeName} logo={best.storeLogo} size="sm" />
            <span className="truncate">{best.storeName}</span>
          </p>
          <p className="mt-1.5 truncate text-[13px] font-semibold">{best.priceText}</p>
          <p className="truncate text-[12px]">
            <UnitPrice price={best.price} pref={pref} />
          </p>
          {row.baseline && (
            <p className="truncate text-[11px] text-muted">
              usual <UnitPrice price={row.baseline} pref={pref} />
            </p>
          )}
        </div>
      </Link>
      <div className="mt-auto flex items-center justify-between px-3 pt-2 pb-3">
        <span className="text-[11px] text-muted">{row.others > 0 ? `+${row.others} more` : ""}</span>
        <AddButton name={row.name} onList={row.onList} />
      </div>
    </div>
  );
}

function SpecialsItem({ row, pref }: { row: SpecialsRow; pref: UnitPreference }) {
  const { best } = row;
  return (
    <div className="flex min-h-14 items-center gap-3 border-line px-3 py-2.5 [&:not(:first-child)]:border-t">
      <Link href={`/items/${row.productId}`} className="flex min-w-0 flex-1 items-center gap-3">
        <DealPhoto src={best.imageUrl} className="h-14 w-14 rounded-xl ring-1 ring-line" />
        <div className="min-w-0 flex-1">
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
        </div>
      </Link>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <VerdictPill verdict={best.judgement.verdict} delta={best.judgement.delta} />
        <AddButton name={row.name} onList={row.onList} />
      </div>
    </div>
  );
}
