import Link from "next/link";
import { notFound } from "next/navigation";
import { AwayTag, Card, Chevron, Empty, HistoryTag, PageHeader, Row, SaleTag, Section, SignPrice, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { CATEGORIES } from "@/core/categories";
import { formatDate } from "@/core/dates";
import { describeInput, formatUnitPrice } from "@/core/prices";
import { compareItems } from "@/core/compare";
import { findLogo } from "@/core/store-icons";
import { judge } from "@/core/verdict";
import { getStoreLogos } from "@/server/flyers";
import { getProductDetail } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { AddToListButton, DeletePackButton, HiddenMatches, ItemEditor, SpecialRow } from "./ItemClient";
import PriceCheck, { ALL_CHIPS } from "./PriceCheck";

const KIND_LABEL = { mass: "by weight", volume: "by volume", count: "per item" } as const;

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const productId = Number(id);
  if (!Number.isInteger(productId)) notFound();
  const settings = await getSettings();
  const [product, logos] = await Promise.all([getProductDetail(productId, settings), getStoreLogos()]);
  if (!product) notFound();

  const { baseline } = product;
  const pref = settings.unitPref;
  const usual = baseline ? formatUnitPrice(baseline, pref) : null;
  const cheapest = compareItems(product.specials)?.rows[0] ?? null;

  return (
    <>
      <PageHeader
        back="/items"
        eyebrow={`${product.category} · compared ${KIND_LABEL[product.kind]}`}
        title={product.name}
      >
        {baseline && usual ? (
          <div className="mt-4 flex items-end gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-bold">What we usually pay</h2>
              <p className="mt-1 text-tag">
                <SignPrice text={usual.primary} className="text-[52px] leading-[0.95]" />
                {usual.secondary && <span className="narrow ml-2 text-[17px] font-semibold whitespace-nowrap text-white">({usual.secondary})</span>}
              </p>
            </div>
            <StoreIcon name={baseline.storeName} logo={findLogo(logos, baseline.storeName)} size="lg" />
          </div>
        ) : null}
        <p className="mt-2 text-[14px] leading-snug text-brand-soft">
          {baseline ? (
            <>
              Lowest regular price at {baseline.storeName}, {formatDate(baseline.paidOn)}.
              {baseline.stale && ` Nothing logged in the last ${settings.verdict.windowMonths} months, so older prices are used.`}
            </>
          ) : (
            <>No regular price paid at a local store yet, so there&apos;s nothing to compare specials against.</>
          )}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <AddToListButton name={product.name} onList={product.onList} />
          <Link
            href={`/log?product=${product.productId}`}
            className="inline-flex h-12 items-center justify-center rounded-2xl bg-white/15 px-4 text-[15px] font-bold text-white transition-transform active:scale-[0.98]"
          >
            Log a price
          </Link>
        </div>
      </PageHeader>

      <Section title="Check a shelf price">
        <PriceCheck
          productId={product.productId}
          name={product.name}
          kind={product.kind}
          chips={product.history.length === 0 ? ALL_CHIPS[product.kind] : undefined}
          baseline={baseline}
          cheapest={cheapest ? { storeName: cheapest.storeName, price: cheapest.price } : null}
          packSize={product.packSize}
          unitPref={pref}
          verdictSettings={settings.verdict}
        />
      </Section>

      <Section title={`On special this week · ${product.specials.length}`}>
        {product.historyNote && (
          <p className="mb-2 text-[14px]">
            <HistoryTag note={product.historyNote} pref={pref} />
            {product.historyNote.kind === "lowest" && <span className="ml-1.5 text-muted">for the best special below</span>}
          </p>
        )}
        {product.specials.length === 0 ? (
          <Empty>Not in this week&apos;s flyers.</Empty>
        ) : (
          <Card>
            {product.specials.map((s) => (
              <SpecialRow key={s.flyerItemId} special={s} productId={product.productId} pref={pref} />
            ))}
          </Card>
        )}
        {product.rejected.length > 0 && <HiddenMatches productId={product.productId} keys={product.rejected} />}
      </Section>

      <Section title="Earlier flyers">
        {product.flyerHistory.length === 0 ? (
          <Empty>
            The app keeps every week&apos;s flyer prices for this item. After a few Thursdays you&apos;ll see them here,
            and specials get a &ldquo;lowest in N weeks&rdquo; tag.
          </Empty>
        ) : (
          <Card>
            {product.flyerHistory.map((w) => (
              <Row key={w.weekStart}>
                <StoreIcon name={w.storeName} logo={w.storeLogo} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-bold">
                    {w.storeName} <span className="font-normal text-muted">· {w.priceText}</span>
                  </p>
                  <p className="truncate text-[14px] text-muted">Week of {formatDate(w.weekStart)} · {w.name}</p>
                </div>
                <p className="shrink-0 text-[15px]">
                  <UnitPrice price={w.price} pref={pref} />
                </p>
              </Row>
            ))}
          </Card>
        )}
      </Section>

      <Section title={`Paid · ${product.history.length}`}>
        {product.history.length === 0 ? (
          <Empty>No prices logged yet.</Empty>
        ) : (
          <Card>
            {product.history.map((h) => {
              const j = judge(h, baseline, settings.verdict, product.storePacks[h.storeId] ?? product.packSize);
              return (
                <Row key={h.id} href={`/log?edit=${h.id}`} className="items-start">
                  <StoreIcon name={h.storeName} logo={findLogo(logos, h.storeName)} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] font-bold">
                      {h.storeName}
                      {!h.local && <AwayTag />}
                      {h.isSale && <SaleTag />}
                    </p>
                    <p className="text-[14px] text-muted">
                      {formatDate(h.paidOn)} · paid {describeInput(h.input)}
                    </p>
                    {h.note && <p className="mt-0.5 text-[14px] italic text-muted">{h.note}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[15px]">
                      <UnitPrice price={h} pref={pref} />
                    </p>
                    <div className="mt-1">
                      <VerdictPill verdict={j.verdict} delta={j.delta} />
                    </div>
                  </div>
                  <Chevron />
                </Row>
              );
            })}
          </Card>
        )}
        <p className="mt-2 text-[14px] leading-snug text-muted">
          Tap a price to fix or delete it. Prices from out-of-town stores are kept as a record and compared too, but never
          become your usual.
        </p>
      </Section>

      {product.packSizes.length > 0 && (
        <Section title="Remembered sizes">
          <Card>
            {product.packSizes.map((p) => (
              <Row key={p.id}>
                <StoreIcon name={p.storeName} logo={findLogo(logos, p.storeName)} size="sm" />
                <p className="min-w-0 flex-1 text-[14px]">
                  <span className="font-semibold">{p.storeName}</span>
                  <span className="text-muted">
                    {" "}
                    · {Number(p.quantity.toFixed(3))} {p.unit}
                  </span>
                </p>
                <DeletePackButton id={p.id} />
              </Row>
            ))}
          </Card>
        </Section>
      )}

      <Section title="Edit item">
        <ItemEditor
          productId={product.productId}
          name={product.name}
          category={product.category}
          kind={product.kind}
          categories={[...CATEGORIES]}
          others={product.otherProducts}
        />
      </Section>
    </>
  );
}
