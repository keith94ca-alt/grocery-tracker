import Link from "next/link";
import { notFound } from "next/navigation";
import { AwayTag, Card, Empty, PageHeader, Row, SaleTag, Section, UnitPrice, VerdictPill } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { describeInput } from "@/core/prices";
import { getProductDetail } from "@/server/queries";
import { getSettings } from "@/server/settings";

const KIND_LABEL = { mass: "by weight", volume: "by volume", count: "per item" } as const;

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const productId = Number(id);
  if (!Number.isInteger(productId)) notFound();
  const settings = await getSettings();
  const product = await getProductDetail(productId, settings.verdict);
  if (!product) notFound();

  const { baseline } = product;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/items" className="hover:text-ink">
            ‹ {product.category} · compared {KIND_LABEL[product.kind]}
          </Link>
        }
        title={product.name}
      />

      <Section title="What we usually pay">
        <Card className="px-4 py-4">
          {baseline ? (
            <>
              <UnitPrice price={baseline} pref={settings.unitPref} size="lg" />
              <p className="mt-1 text-[13px] text-muted">
                Lowest regular price at {baseline.storeName}, {formatDate(baseline.paidOn)}.
                {baseline.stale && ` Nothing logged in the last ${settings.verdict.windowMonths} months, so this older price is used.`}
              </p>
            </>
          ) : (
            <p className="text-[13px] text-muted">
              No regular price paid at a local store yet, so there&apos;s nothing to compare specials against.
            </p>
          )}
        </Card>
      </Section>

      <Section title={`Paid · ${product.history.length}`}>
        {product.history.length === 0 ? (
          <Empty>No prices logged yet.</Empty>
        ) : (
          <Card>
            {product.history.map((h) => (
              <Row key={h.id} className="items-start">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {h.storeName}
                    {!h.local && <AwayTag />}
                    {h.isSale && <SaleTag />}
                  </p>
                  <p className="text-[12px] text-muted">
                    {formatDate(h.paidOn)} · paid {describeInput(h.input)}
                  </p>
                  {h.note && <p className="mt-0.5 text-[12px] italic text-muted">{h.note}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[13px]">
                    <UnitPrice price={h} pref={settings.unitPref} />
                  </p>
                  <div className="mt-1">
                    <VerdictPill verdict={h.judgement.verdict} delta={h.judgement.delta} />
                  </div>
                </div>
              </Row>
            ))}
          </Card>
        )}
        <p className="mt-2 text-[12px] leading-snug text-muted">
          Each price is compared with your usual (lowest regular local) price. Prices from away stores are kept as a
          record and compared too, but never become your usual.
        </p>
      </Section>
    </>
  );
}
