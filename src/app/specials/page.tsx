import Link from "next/link";
import { Card, Empty, PageHeader, Section, UnitPrice, VerdictPill } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { getSettings } from "@/server/settings";
import { type SpecialsRow, getSpecialsView } from "@/server/specials";
import type { UnitPreference } from "@/core/prices";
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
          <Card>{good.map((r) => <SpecialsItem key={r.productId} row={r} pref={pref} />)}</Card>
        )}
      </Section>

      {other.length > 0 && (
        <Section title={`Also in the flyers · ${other.length}`}>
          <Card>{other.map((r) => <SpecialsItem key={r.productId} row={r} pref={pref} />)}</Card>
          <p className="mt-2 text-[12px] leading-snug text-muted">
            ≈ is about what you usually pay, + is more. ? means the flyer gives no size to compare; open the item to add
            one. New means you haven&apos;t logged a regular price yet.
          </p>
        </Section>
      )}
    </>
  );
}

function SpecialsItem({ row, pref }: { row: SpecialsRow; pref: UnitPreference }) {
  return (
    <div className="flex min-h-14 items-center gap-3 border-line px-4 py-3 [&:not(:first-child)]:border-t">
      <Link href={`/items/${row.productId}`} className="min-w-0 flex-1">
        <p className="truncate font-semibold">{row.name}</p>
        <p className="truncate text-[12px] text-muted">
          {row.best.storeName} · {row.best.priceText}
          {row.others > 0 && ` · +${row.others} more`}
        </p>
        <p className="truncate text-[12px]">
          <UnitPrice price={row.best.price} pref={pref} />
          {row.baseline && (
            <span className="text-muted">
              {" "}
              vs <UnitPrice price={row.baseline} pref={pref} />
            </span>
          )}
        </p>
      </Link>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <VerdictPill verdict={row.best.judgement.verdict} delta={row.best.judgement.delta} />
        <AddButton name={row.name} onList={row.onList} />
      </div>
    </div>
  );
}
