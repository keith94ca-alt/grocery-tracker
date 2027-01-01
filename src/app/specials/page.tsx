import Link from "next/link";
import { PhotoButton } from "@/components/PhotoViewer";
import { Card, Chevron, Empty, Ends, LINK_BUTTON, Note, OtherUnit, PageHeader, PriceTag, RegularPrice, Row, Section, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { guessCategory } from "@/core/categories";
import { type Ranked, nextStore } from "@/core/compare";
import { formatDate } from "@/core/dates";
import type { UnitPreference } from "@/core/prices";
import type { Kind } from "@/core/units";
import { type VerdictSettings, judge } from "@/core/verdict";
import { type FlyerSearch, type FlyerSearchResult, searchFlyers } from "@/server/flyer-search";
import { getSettings } from "@/server/settings";
import { getSpecialsView } from "@/server/specials";
import { getStoreLogos } from "@/server/flyers";
import { findLogo } from "@/core/store-icons";
import PriceCheck, { ALL_CHIPS } from "../items/[id]/PriceCheck";
import { DealCard, SpecialsItem } from "./cards";
import SizeEditor from "@/components/SizeEditor";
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
        <PageHeader open eyebrow="This week's flyers" title="Specials" />
        <SearchBox key={q} initial={q} />
        <SearchResults search={search} typed={q} pref={pref} verdict={settings.verdict} />
      </>
    );
  }

  const [{ good, other, status }, logos] = await Promise.all([getSpecialsView(settings), getStoreLogos()]);
  return (
    <>
      <PageHeader open eyebrow={`Week of ${formatDate(status.weekStart)} · ${status.items.toLocaleString("en-CA")} flyer items`} title="Specials" />
      <SearchBox key="" initial="" />

      {status.included.length > 0 && (
        <nav aria-label="Browse a store's flyer" className="mb-7">
          <h2 className="mb-3 text-[18px] font-bold">Browse a store&apos;s flyer</h2>
          {/* a grid, not a sideways scroll: a hidden scroll row looked like only five stores (and can't be scrolled with a mouse) */}
          <div className="grid grid-cols-5 gap-x-1.5 gap-y-3 sm:grid-cols-6">
            {[...status.included].sort((a, b) => a.localeCompare(b)).map((s) => (
              <Link key={s} href={`/specials/${encodeURIComponent(s)}`} className="flex min-w-0 flex-col items-center gap-1.5 transition-transform active:scale-95">
                <StoreIcon name={s} logo={findLogo(logos, s)} size="lg" className="shadow-card" />
                <span className="narrow line-clamp-2 w-full text-center text-[13px] leading-[1.15] font-semibold [overflow-wrap:anywhere]">{s}</span>
              </Link>
            ))}
          </div>
        </nav>
      )}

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
            {good.map((r, i) => (
              <DealCard key={r.productId} row={r} pref={pref} feature={i === 0 || (i === good.length - 1 && good.length % 2 === 0)} />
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
          <p className="mt-2.5 text-[13.5px] leading-snug text-muted">
            ≈ is about what you usually pay, + is more. ? means the flyer gives no size to compare; open the item to add
            one. New means you haven&apos;t logged a regular price yet.
          </p>
        </Section>
      )}

      <p className="text-[13.5px] leading-snug text-muted">
        Flipp flyers near {status.postalCode.slice(0, 3)} {status.postalCode.slice(3)}, from {status.included.length} stores. Good and
        bad are judged against what you usually pay. Search finds anything, even what you don&apos;t usually buy.
        {status.failedSearches > 0 && ` ${status.failedSearches} searches failed and will be retried.`}
      </p>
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
              <ResultRow key={r.key} r={r} typed={typed} pref={pref} kind={c.kind} />
            ))}
          </Card>
          <p className="mt-2.5 text-[13.5px] leading-snug text-muted">
            The flyer gives no {c.kind === "count" ? "count" : "weight or size"} for these, so they can&apos;t go in the list
            above.{c.kind !== "count" && " If the pack shows it (in the photo or in the store), enter it and it moves up. It's remembered for next time."}
          </p>
        </Section>
      )}

      {search.items.length > 0 && (
        <Section title="Your items">
          <Card>
            {search.items.map((i) => (
              <Row key={i.id} href={`/items/${i.id}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[17px] font-bold">{i.name}</p>
                  <p className="truncate text-[14px] text-muted">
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
          <p className="mt-2.5 text-[13.5px] leading-snug text-muted">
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
          <p className="min-w-0 flex-1 text-[15px] leading-snug">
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
      <p className="mt-2.5 text-[13.5px] leading-snug text-muted">
        Ranked {PER_LABEL[c.kind]}. Check the photos: bone-in, boneless and frozen can be on the same list. Tap a photo to
        see it bigger.
      </p>
    </Section>
  );
}

function CompareRow({ r, first, typed, pref }: { r: Ranked<FlyerSearchResult>; first: boolean; typed: string; pref: UnitPreference }) {
  const it = r.item;
  return (
    <div data-compare-row className={`flex gap-3 border-t border-line p-3 ${first ? "bg-good-bg" : ""}`}>
      <PhotoButton src={it.imageUrl} info={dealInfo(it)} className={`${first ? "h-28 w-28" : "h-[5.25rem] w-[5.25rem]"} rounded-2xl ring-1 ring-line`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[15px] font-bold">
          <StoreIcon name={it.storeName} logo={it.storeLogo} size="sm" />
          <span className="min-w-0 flex-1 truncate">{it.storeName}</span>
          <span data-rank className={`narrow shrink-0 text-[14px] font-extrabold ${first ? "rounded-lg bg-good px-2 py-0.5 text-white" : "text-muted"}`}>
            {first ? "Cheapest" : `+${Math.round(r.vsCheapest * 100)}%`}
          </span>
        </div>
        {first ? (
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2">
            <PriceTag price={r.price} pref={pref} size="lg" />
            <OtherUnit price={r.price} pref={pref} className="text-[15px]" />
          </p>
        ) : (
          <p className="mt-0.5 text-[18px]">
            <UnitPrice price={r.price} pref={pref} />
          </p>
        )}
        <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted">
          <span className="font-semibold text-ink">{it.priceText}</span>
          {it.pack && ` for ${it.pack}`} · {it.name}
        </p>
        <div className="mt-0.5 flex items-center gap-2">
          <p className="flex min-w-0 flex-1 flex-wrap gap-x-2 text-[13px]">
            <Ends validTo={it.validTo} />
            {it.regularCents && <RegularPrice priceCents={it.priceCents} regularCents={it.regularCents} />}
          </p>
          <AddButton name={it.product?.name ?? typed} onList={it.product?.onList ?? false} />
        </div>
        {it.sizeOverride && (
          <div className="mt-1">
            <SizeEditor flyerKey={it.flyerKey} storeName={it.storeName} current={it.sizeOverride} />
          </div>
        )}
      </div>
    </div>
  );
}

function dealInfo(r: FlyerSearchResult) {
  return { storeName: r.storeName, storeLogo: r.storeLogo, priceText: r.priceText, name: r.name, saleStory: r.saleStory, regularCents: r.regularCents, validTo: r.validTo, flippUrl: r.flippUrl };
}

function ResultRow({ r, typed, pref, kind }: { r: FlyerSearchResult; typed: string; pref: UnitPreference; kind?: Kind }) {
  return (
    <div className="flex gap-3 border-line p-3 [&:not(:first-child)]:border-t">
      <PhotoButton src={r.imageUrl} info={dealInfo(r)} className="h-[5.25rem] w-[5.25rem] rounded-2xl ring-1 ring-line" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[15px] font-bold">
          <StoreIcon name={r.storeName} logo={r.storeLogo} size="sm" />
          <span className="min-w-0 flex-1 truncate">{r.storeName}</span>
          {r.judgement && <VerdictPill verdict={r.judgement.verdict} delta={r.judgement.delta} />}
        </div>
        <p className="mt-0.5 text-[17px]">
          <span className="narrow font-bold">{r.priceText}</span> <RegularPrice priceCents={r.priceCents} regularCents={r.regularCents} className="text-[13px] font-normal" />
        </p>
        <p className="line-clamp-2 text-[13px] leading-snug text-muted">{r.name}</p>
        <div className="mt-0.5 flex items-end gap-2">
          <div className="min-w-0 flex-1 text-[13.5px] leading-snug">
            <p>
              <UnitPrice price={r.price} pref={pref} /> <Ends validTo={r.validTo} />
            </p>
            {r.product && (
              <Link href={`/items/${r.product.id}`} className="block text-muted">
                {r.judgement?.baseline ? (
                  <>
                    usual <UnitPrice price={r.judgement.baseline} pref={pref} /> at {r.judgement.baseline.storeName}
                  </>
                ) : (
                  <>{r.product.name}: no usual price yet</>
                )}
              </Link>
            )}
          </div>
          <AddButton name={r.product?.name ?? typed} onList={r.product?.onList ?? false} />
        </div>
        {(!r.sizeKnown || r.sizeOverride) && (
          <div className="mt-2">
            <SizeEditor flyerKey={r.flyerKey} storeName={r.storeName} current={r.sizeOverride} defaultUnit={kind === "volume" ? "L" : "kg"} />
          </div>
        )}
      </div>
    </div>
  );
}
