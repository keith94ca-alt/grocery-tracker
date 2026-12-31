import { AwayTag, Card, Chevron, DealPhoto, Empty, PageHeader, Row, Section, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { categoryOrder } from "@/core/categories";
import { formatDate } from "@/core/dates";
import { nameKey } from "@/core/names";
import { getProductSummaries } from "@/server/queries";
import { getSettings } from "@/server/settings";
import ItemsFilter from "./ItemsFilter";

export default async function ItemsPage() {
  const settings = await getSettings();
  const products = await getProductSummaries(settings);

  const byCategory = new Map<string, typeof products>();
  for (const p of products) byCategory.set(p.category, [...(byCategory.get(p.category) ?? []), p]);
  const categories = [...byCategory.keys()].sort((a, b) => categoryOrder(a) - categoryOrder(b));

  return (
    <>
      <PageHeader eyebrow="What we buy" title="Items" />
      {products.length === 0 ? (
        <Empty>No items yet. Add one to the shopping list or log a price.</Empty>
      ) : (
        <ItemsFilter names={products.map((p) => nameKey(p.name))}>
          {categories.map((cat) => (
            <Section key={cat} title={cat}>
              <Card>
                {byCategory.get(cat)!.map((p) => (
                  <Row key={p.productId} href={`/items/${p.productId}`} className="data-item">
                    <div className="min-w-0 flex-1" data-name={nameKey(p.name)}>
                      <p className="truncate font-semibold">{p.name}</p>
                      {p.baseline ? (
                        <p className="truncate text-[12px] text-muted">
                          Usual <UnitPrice price={p.baseline} pref={settings.unitPref} /> · {p.baseline.storeName}
                          {p.baseline.stale && ` · ${formatDate(p.baseline.paidOn)}`}
                        </p>
                      ) : p.latest ? (
                        <p className="truncate text-[12px] text-muted">
                          Paid <UnitPrice price={p.latest} pref={settings.unitPref} /> · {p.latest.storeName}
                          {!p.latest.local && <AwayTag />}
                        </p>
                      ) : (
                        <p className="text-[12px] text-muted">No price paid yet</p>
                      )}
                      {p.best && (
                        <p className="truncate text-[12px]">
                          <StoreIcon name={p.best.storeName} logo={p.best.storeLogo} size="xs" className="mr-1 -mt-0.5" />
                          This week: {p.best.storeName} <UnitPrice price={p.best.price} pref={settings.unitPref} />
                        </p>
                      )}
                    </div>
                    {p.best && (
                      <>
                        <DealPhoto src={p.best.imageUrl} className="h-10 w-10 rounded-lg ring-1 ring-line" />
                        <VerdictPill verdict={p.best.judgement.verdict} delta={p.best.judgement.delta} />
                      </>
                    )}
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
