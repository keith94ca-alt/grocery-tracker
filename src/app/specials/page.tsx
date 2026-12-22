import Link from "next/link";
import { PhotoButton } from "@/components/PhotoViewer";
import { Card, Chevron, Empty, HistoryTag, LINK_BUTTON, Note, PageHeader, RegularPrice, Row, Section, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { guessCategory } from "@/core/categories";
import { type Ranked, nextStore } from "@/core/compare";
import { formatDate } from "@/core/dates";
import { packLabel } from "@/core/flyer";
import type { UnitPreference } from "@/core/prices";
import type { Kind } from "@/core/units";
import { type VerdictSettings, judge } from "@/core/verdict";
import { type FlyerSearch, type FlyerSearchResult, searchFlyers } from "@/server/flyer-search";
import { getSettings } from "@/server/settings";
import { type SpecialsRow, getSpecialsView } from "@/server/specials";
import PriceCheck, { ALL_CHIPS } from "../items/[id]/PriceCheck";
import { AddButton, RefreshButton, SearchBox, WhileFetching } from "./SpecialsClient";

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
        <SearchResults search={search} typed={q} pref={pref} verdict={settings.verdict} />
      </>
    );
  }

  const { good, other, status } = await getSpecialsView(settings);
  return (
    <>
      <PageHeader eyebrow={`Week of ${formatDate(status.weekStart)}`} title="Specials" />
      <SearchBox key="" initial="" />
      <p className="mb-4 text-[12px] leading-snug text-muted">
        Search anything, even what you don&apos;t usually buy, to see which store is cheapest and check a shelf price.
        Below: this week&apos;s Flipp flyers near {status.postalCode.slice(0, 3)} {status.postalCode.slice(3)} for the
        things you buy, compared with what you usually pay. {status.items} flyer items from {status.included.length} stores.
        {status.failedSearches > 0 && ` ${status.failedSearches} searches failed and will be retried.`}
      </p>

      {status.fetching && (
        <div className="mb-4">
          <WhileFetching />
          <Note>Fetching this week&apos;s flyers… they show up here as they come in.</Note>
        </div>
      )}

      <Section title={`Cheaper than usual · ${good.length}`} aside={<RefreshButton />}>
        {good.length === 0 ? (
          <Empty>
            {status.included.length === 0 && status.items > 0
              ? "No flyer stores are selected. Pick some in Settings."
              : status.fetching || status.searches === 0
                ? "Nothing yet. This week's flyers are still being fetched."
                : "Nothing you buy is cheaper than usual this week."}
          </Empty>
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

function SearchResults({
  search,
  typed,
  pref,
  verdict,
}: {
  search: FlyerSearch;
  typed: string;
  pref: UnitPreference;
  verdict: VerdictSettings;
}) {
  const { comparison: c, usual } = search;
  const related = search.results.filter((r) => !r.matches);
  const cheapest = c?.rows[0] ?? null;
  const kind: Kind = c?.kind ?? usual?.baseline?.kind ?? (["Meat", "Seafood", "Produce", "Deli"].includes(guessCategory(typed)) ? "mass" : "count");

  return (
    <>
      {search.error && (
        <div className="mb-4">
          <Note tone="bad">{search.error}</Note>
        </div>
      )}

      <Section title={`Shelf price for ${typed}`}>
        <PriceCheck
          productId={usual?.id ?? null}
          name={usual?.name ?? typed}
          kind={kind}
          chips={usual ? undefined : ALL_CHIPS[kind]}
          baseline={usual?.baseline ?? null}
          cheapest={cheapest ? { storeName: cheapest.storeName, price: cheapest.price } : null}
          packSize={usual?.packSize ?? null}
          unitPref={pref}
          verdictSettings={verdict}
        />
      </Section>

      {!search.error && (!c || (c.rows.length === 0 && c.notComparable.length === 0)) && (
        <Section title="This week's flyers">
          <Empty>Nothing in this week&apos;s grocery flyers for &ldquo;{typed}&rdquo;.</Empty>
        </Section>
      )}

      {c && c.rows.length > 0 && <Compare c={c} typed={typed} pref={pref} usual={usual} verdict={verdict} />}

      {c && c.notComparable.length > 0 && (
        <Section title={`Can't compare ${PER_LABEL[c.kind]} · ${c.notComparable.length}`}>
          <Card>
            {c.notComparable.map((r) => (
              <ResultRow key={r.key} r={r} typed={typed} pref={pref} />
            ))}
          </Card>
          <p className="mt-2 text-[12px] leading-snug text-muted">
            The flyer gives no {c.kind === "count" ? "count" : "weight or size"} for these, so they can&apos;t go in the list
            above.
          </p>
        </Section>
      )}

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

      {related.length > 0 && (
        <Section title={`Also came up · ${related.length}`}>
          <Card>
            {related.map((r) => (
              <ResultRow key={r.key} r={r} typed={typed} pref={pref} />
            ))}
          </Card>
          <p className="mt-2 text-[12px] leading-snug text-muted">
            Flipp thought these were related, but the name isn&apos;t &ldquo;{typed}&rdquo;, so they&apos;re left out of
            the comparison.
          </p>
        </Section>
      )}
    </>
  );
}

const PER_LABEL: Record<Kind, string> = { mass: "per kg", volume: "per litre", count: "per item" };

/** Every flyer item for the search, cheapest first, each with its photo so bone-in vs boneless is obvious. */
function Compare({
  c,
  typed,
  pref,
  usual,
  verdict,
}: {
  c: NonNullable<FlyerSearch["comparison"]>;
  typed: string;
  pref: UnitPreference;
  usual: FlyerSearch["usual"];
  verdict: VerdictSettings;
}) {
  const top = c.rows[0]!;
  const next = nextStore(c);
  const vsUsual = usual?.baseline ? judge(top.price, usual.baseline, verdict, usual.packSize) : null;
  return (
    <Section
      title={c.storeCount === 1 ? `Only at ${top.storeName} this week` : `Cheapest first · ${c.storeCount} stores`}
      aside={
        <Link href="/specials" className={LINK_BUTTON}>
          Clear
        </Link>
      }
    >
      <Card>
        <div className="flex items-start gap-3 px-4 py-3">
          <p className="min-w-0 flex-1 text-[13px] leading-snug">
            <b>{top.storeName}</b> is cheapest at{" "}
            <b>
              <UnitPrice price={top.price} pref={pref} />
            </b>
            .
            {next ? (
              <>
                {" "}
                Next store: {next.storeName}, <b>{Math.round(next.vsCheapest * 100)}% more</b>.
              </>
            ) : (
              <> No other grocery flyer has {typed} this week.</>
            )}
            {vsUsual?.baseline && (
              <span className="text-muted">
                {" "}
                You usually pay <UnitPrice price={vsUsual.baseline} pref={pref} /> at {vsUsual.baseline.storeName}.
              </span>
            )}
          </p>
          {vsUsual && vsUsual.delta !== null && <VerdictPill verdict={vsUsual.verdict} delta={vsUsual.delta} />}
        </div>
        {c.rows.map((r, i) => (
          <CompareRow key={r.item.key} r={r} first={i === 0} typed={typed} pref={pref} />
        ))}
      </Card>
      <p className="mt-2 text-[12px] leading-snug text-muted">
        Ranked {PER_LABEL[c.kind]}. Check the photos: bone-in, boneless and frozen can be on the same list. Tap a photo to
        see it bigger.
      </p>
    </Section>
  );
}

function CompareRow({ r, first, typed, pref }: { r: Ranked<FlyerSearchResult>; first: boolean; typed: string; pref: UnitPreference }) {
  const it = r.item;
  return (
    <div data-compare-row className={`flex gap-3 border-t border-line px-3 py-3 ${first ? "bg-good-bg/60" : ""}`}>
      <PhotoButton src={it.imageUrl} info={dealInfo(it)} className={`${first ? "h-24 w-24" : "h-[4.5rem] w-[4.5rem]"} rounded-xl ring-1 ring-line`} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <StoreIcon name={it.storeName} logo={it.storeLogo} size="sm" />
          <span className="truncate">{it.storeName}</span>
        </p>
        <p className={first ? "text-[17px]" : "text-[15px]"}>
          <UnitPrice price={r.price} pref={pref} />
        </p>
        <p className="line-clamp-2 text-[12px] leading-snug text-muted">
          <span className="font-semibold text-ink">{it.priceText}</span>
          {it.pack && ` for ${it.pack}`} · {it.name}
        </p>
        {it.regularCents && (
          <p className="text-[12px]">
            <RegularPrice priceCents={it.priceCents} regularCents={it.regularCents} />
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <span data-rank className={`text-[13px] font-bold ${first ? "text-good" : "text-muted"}`}>{first ? "Cheapest" : `+${Math.round(r.vsCheapest * 100)}%`}</span>
        <AddButton name={it.product?.name ?? typed} onList={it.product?.onList ?? false} />
      </div>
    </div>
  );
}

function dealInfo(r: FlyerSearchResult) {
  return { storeName: r.storeName, storeLogo: r.storeLogo, priceText: r.priceText, name: r.name, saleStory: r.saleStory, regularCents: r.regularCents, validTo: r.validTo };
}

function ResultRow({ r, typed, pref }: { r: FlyerSearchResult; typed: string; pref: UnitPreference }) {
  return (
    <div className="flex gap-3 border-line px-3 py-3 [&:not(:first-child)]:border-t">
      <PhotoButton
        src={r.imageUrl}
        info={dealInfo(r)}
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
        <p className="mt-1.5 truncate text-[13px] font-semibold">
          {best.priceText}
          {packLabel(best.input, best.multiBuy) && <span className="font-normal text-muted"> · {packLabel(best.input, best.multiBuy)}</span>}
        </p>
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
