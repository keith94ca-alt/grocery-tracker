import { Card, Chevron, Empty, PageHeader, Row, Section, UnitPrice, AwayTag } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { getProductSummaries } from "@/server/queries";
import { getSettings } from "@/server/settings";

export default async function ItemsPage() {
  const settings = await getSettings();
  const products = await getProductSummaries(settings.verdict);

  const byCategory = new Map<string, typeof products>();
  for (const p of products) {
    const list = byCategory.get(p.category) ?? [];
    list.push(p);
    byCategory.set(p.category, list);
  }
  const categories = [...byCategory.keys()].sort((a, b) => (a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b)));

  return (
    <>
      <PageHeader eyebrow="What we buy" title="Items" right={<span className="pb-1 text-sm text-muted">{products.length}</span>} />
      {products.length === 0 && <Empty>No items yet.</Empty>}
      {categories.map((cat) => (
        <Section key={cat} title={cat}>
          <Card>
            {byCategory.get(cat)!.map((p) => (
              <Row key={p.id} href={`/items/${p.id}`}>
                <div className="min-w-0 flex-1">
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
                </div>
                <Chevron />
              </Row>
            ))}
          </Card>
        </Section>
      ))}
    </>
  );
}
