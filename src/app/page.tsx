import Link from "next/link";
import { Card, Empty, PageHeader, Row, Section, UnitPrice } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { getList } from "@/server/queries";
import { getSettings } from "@/server/settings";

export default async function ListPage() {
  const [list, settings] = await Promise.all([getList(), getSettings()]);
  const toBuy = list.filter((i) => !i.checked);
  const done = list.filter((i) => i.checked);

  return (
    <>
      <PageHeader eyebrow="Shared list" title="Our list" right={<span className="pb-1 text-sm text-muted">{toBuy.length} to buy</span>} />

      <p className="mb-4 rounded-2xl bg-chip px-4 py-3 text-[13px] leading-snug text-muted">
        v2 preview. Adding and ticking off items comes in phase 2, and this week&apos;s specials in phase 3. For now
        this shows your imported list with the last price you paid.
      </p>

      {list.length === 0 ? (
        <Empty>
          The list is empty. If you used v1, import its data in <Link className="font-semibold text-ink underline" href="/settings">Settings</Link>.
        </Empty>
      ) : (
        <>
          <Section title="To buy">
            <Card>
              {toBuy.map((item) => (
                <Row key={item.id} href={item.productId ? `/items/${item.productId}` : undefined}>
                  <span className="h-6 w-6 shrink-0 rounded-full border-2 border-[#cfc8bb]" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{item.name}</p>
                    <p className="truncate text-[12px] text-muted">
                      {item.latest ? (
                        <>
                          Paid <UnitPrice price={item.latest} pref={settings.unitPref} /> · {item.latest.storeName} ·{" "}
                          {formatDate(item.latest.paidOn)}
                        </>
                      ) : (
                        "No price paid yet"
                      )}
                    </p>
                  </div>
                </Row>
              ))}
            </Card>
          </Section>
          {done.length > 0 && (
            <Section title="Done">
              <Card>
                {done.map((item) => (
                  <Row key={item.id}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-white" aria-hidden>
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3}>
                        <path d="M5 12l5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                    <p className="truncate text-muted line-through">{item.name}</p>
                  </Row>
                ))}
              </Card>
            </Section>
          )}
        </>
      )}
    </>
  );
}
