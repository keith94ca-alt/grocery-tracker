import Link from "next/link";
import { PhotoButton } from "@/components/PhotoViewer";
import { Card, Chevron, Empty, HistoryTag, Note, PageHeader, RegularPrice, Row, Section, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { formatDate } from "@/core/dates";
import type { UnitPreference } from "@/core/prices";
import { type FlyerSearch, type FlyerSearchResult, searchFlyers } from "@/server/flyer-search";
import { getSettings } from "@/server/settings";
import { type SpecialsRow, getSpecialsView } from "@/server/specials";
import { AddButton, RefreshButton, SearchBox } from "./SpecialsClient";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function SpecialsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim() ?? "";
  const settings = await getSettings();
  const pref = settings.unitPref;

  if (q) {
    const search = await searchFlyers(q, settings);
    return (
      <>
        <PageHeader eyebrow="This week's flyers" title="Specials" />
        <SearchBox key={q} initial={q} />
        <SearchResults search={search} typed={q} pref={pref} />
      </>
    );
  }

  const { good, other, status } = await getSpecialsView(settings);
  return (
    <>
      <PageHeader eyebrow={`Week of ${formatDate(status.weekStart)}`} title="Specials" />
      <SearchBox key="" initial="" />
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

function SearchResults({ search, typed, pref }: { search: FlyerSearch; typed: string; pref: UnitPreference }) {
  return (
    <>
      {search.items.length > 0 && (
        <Section title="Your items">
          <Card>
            {search.items.map((i) => (
              <Row key={i.id} href={`/items/${i.id}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{i.name}</p>
                  <p className="truncate text-[12px] text-muted">
                    {i.baseline ? (
                      <>
                        Usual <UnitPrice price={i.baseline} pref={pref} /> · {i.baseline.storeName}
                      </>
                    ) : (
                      "No regular price logged yet"
                    )}
                  </p>
                </div>
                <Chevron />
              </Row>
            ))}
          </Card>
        </Section>
      )}

      <Section
        title={`In this week's flyers · ${search.results.length}`}
        aside={
          <Link href="/specials" className="text-[12px] font-semibold text-muted underline-offset-2 active:underline">
            Clear
          </Link>
        }
      >
        {search.error ? (
          <Note tone="bad">{search.error}</Note>
        ) : search.results.length === 0 ? (
          <Empty>Nothing in this week&apos;s grocery flyers for &ldquo;{typed}&rdquo;.</Empty>
        ) : (
          <>
            <Card>
              {search.results.map((r) => (
                <ResultRow key={r.key} r={r} typed={typed} pref={pref} />
              ))}
            </Card>
            <p className="mt-2 text-[12px] leading-snug text-muted">
              Cheapest per kg / L / item first. The coloured tag compares it with what you usually pay, when it&apos;s
              something you buy. Tap a photo to see it bigger.
            </p>
          </>
        )}
      </Section>
    </>
  );
}

function ResultRow({ r, typed, pref }: { r: FlyerSearchResult; typed: string; pref: UnitPreference }) {
  return (
    <div className="flex gap-3 border-line px-3 py-3 [&:not(:first-child)]:border-t">
      <PhotoButton
        src={r.imageUrl}
        info={{ storeName: r.storeName, storeLogo: r.storeLogo, priceText: r.priceText, name: r.name, saleStory: r.saleStory, regularCents: r.regularCents, validTo: r.validTo }}
        className="h-[4.5rem] w-[4.5rem] rounded-xl ring-1 ring-line"
      />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 font-semibold">
          <StoreIcon name={r.storeName} logo={r.storeLogo} size="sm" />
          <span className="truncate">{r.storeName}</span>
        </p>
        <p className="text-[13px] font-semibold">
          {r.priceText} <RegularPrice priceCents={r.priceCents} regularCents={r.regularCents} className="text-[12px] font-normal" />
        </p>
        <p className="truncate text-[12px] text-muted">{r.name}</p>
        <p className="text-[13px]">
          <UnitPrice price={r.price} pref={pref} />
        </p>
        {r.product && (
          <Link href={`/items/${r.product.id}`} className="block truncate text-[12px] text-muted">
            {r.judgement?.baseline ? (
              <>
                vs usual <UnitPrice price={r.judgement.baseline} pref={pref} /> at {r.judgement.baseline.storeName}
              </>
            ) : (
              <>{r.product.name}: no usual price yet</>
            )}
          </Link>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {r.judgement && <VerdictPill verdict={r.judgement.verdict} delta={r.judgement.delta} />}
        <AddButton name={r.product?.name ?? typed} onList={r.product?.onList ?? false} />
      </div>
    </div>
  );
}

function DealCard({ row, pref }: { row: SpecialsRow; pref: UnitPreference }) {
  const { best } = row;
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-line bg-card">
      <PhotoButton
        src={best.imageUrl}
        info={{ storeName: best.storeName, storeLogo: best.storeLogo, priceText: best.priceText, name: best.name, saleStory: best.saleStory, regularCents: best.regularCents, validTo: best.validTo }}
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
        <p className="mt-1.5 truncate text-[13px] font-semibold">{best.priceText}</p>
        <p className="truncate text-[12px]">
          <UnitPrice price={best.price} pref={pref} />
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

function SpecialsItem({ row, pref }: { row: SpecialsRow; pref: UnitPreference }) {
  const { best } = row;
  return (
    <div className="flex min-h-14 items-center gap-3 border-line px-3 py-2.5 [&:not(:first-child)]:border-t">
      <PhotoButton
        src={best.imageUrl}
        info={{ storeName: best.storeName, storeLogo: best.storeLogo, priceText: best.priceText, name: best.name, saleStory: best.saleStory, regularCents: best.regularCents, validTo: best.validTo }}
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
        {(best.regularCents || row.history) && (
          <p className="flex flex-wrap items-center gap-x-2 truncate text-[11px]">
            <RegularPrice priceCents={best.input.priceCents} regularCents={best.regularCents} />
            <HistoryTag note={row.history} pref={pref} />
          </p>
        )}
      </Link>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <VerdictPill verdict={best.judgement.verdict} delta={best.judgement.delta} />
        <AddButton name={row.name} onList={row.onList} />
      </div>
    </div>
  );
}
