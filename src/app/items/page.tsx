import Link from "next/link";
import { AwayTag, Card, Chevron, DealPhoto, Empty, PageHeader, Row, Section, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { categoryOrder } from "@/core/categories";
import { formatDate } from "@/core/dates";
import { nameKey } from "@/core/names";
import { formatUnitPrice } from "@/core/prices";
import { getProductSummaries } from "@/server/queries";
import { getSettings } from "@/server/settings";
import ProductScan from "@/components/ProductScan";
import ItemsFilter from "./ItemsFilter";

export default async function ItemsPage() {
  const settings = await getSettings();
  const products = await getProductSummaries(settings);

  const byCategory = new Map<string, typeof products>();
  for (const p of products) byCategory.set(p.category, [...(byCategory.get(p.category) ?? []), p]);
  const categories = [...byCategory.keys()].sort((a, b) => categoryOrder(a) - categoryOrder(b));

  return (
    <>
      <PageHeader
        open={products.length > 0}
        eyebrow={products.length > 0 ? `${products.length} things we buy` : undefined}
        title="Items"
        right={
          <Link href="/reports" className="flex h-11 shrink-0 items-center gap-2 rounded-2xl bg-tag pr-4 pl-3 text-[15px] font-bold text-ink shadow-card transition-transform active:scale-95">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
              <path d="M4 20V10M10 20V4M16 20v-6M22 20H2" />
            </svg>
            Reports
          </Link>
        }
      />
      {products.length === 0 ? (
        <Empty>No items yet. Add one to the shopping list or log a price.</Empty>
      ) : (
        <ItemsFilter names={products.map((p) => nameKey(p.name))} scan={<ProductScan names={products.map((p) => p.name)} />}>
          {categories.map((cat) => (
            <Section key={cat} title={cat}>
              <Card>
                {byCategory.get(cat)!.map((p) => (
                  <Row key={p.productId} href={`/items/${p.productId}`} className="data-item">
                    {p.best?.imageUrl ? (
                      <DealPhoto src={p.best.imageUrl} className="h-14 w-14 rounded-2xl ring-1 ring-line" />
                    ) : (
                      <span aria-hidden className="display flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-chip text-[24px] text-brand/45">
                        {p.name.trim().charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1" data-name={nameKey(p.name)}>
                      <p className="flex items-start gap-2">
                        <span className="line-clamp-2 min-w-0 flex-1 text-[17px] leading-tight font-bold">{p.name}</span>
                        {p.best && <VerdictPill verdict={p.best.judgement.verdict} delta={p.best.judgement.delta} />}
                      </p>
                      {p.baseline ? (
                        <p className="mt-0.5 truncate text-[14px] text-muted">
                          Usual{" "}
                          <span className="text-ink">
                            <UnitPrice price={p.baseline} pref={settings.unitPref} />
                          </span>{" "}
                          · {p.baseline.storeName}
                          {p.baseline.stale && ` · ${formatDate(p.baseline.paidOn)}`}
                        </p>
                      ) : p.latest ? (
                        <p className="mt-0.5 truncate text-[14px] text-muted">
                          Paid{" "}
                          <span className="text-ink">
                            <UnitPrice price={p.latest} pref={settings.unitPref} />
                          </span>{" "}
                          · {p.latest.storeName}
                          {!p.latest.local && <AwayTag />}
                        </p>
                      ) : (
                        !p.best && <p className="mt-0.5 text-[14px] text-muted">No price paid yet</p>
                      )}
                      {p.best && (
                        <p className="mt-0.5 flex items-center gap-1.5 text-[14px]">
                          <StoreIcon name={p.best.storeName} logo={p.best.storeLogo} size="xs" />
                          <span className="narrow min-w-0 truncate">This week at {p.best.storeName}</span>
                          <span className="narrow shrink-0 font-bold">{formatUnitPrice(p.best.price, settings.unitPref).primary}</span>
                        </p>
                      )}
                    </div>
                    <Chevron />
                  </Row>
                ))}
              </Card>
            </Section>
          ))}
        </ItemsFilter>
      )}
    </>
  );
}
