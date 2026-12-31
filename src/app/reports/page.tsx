import Link from "next/link";
import { AddButton } from "@/app/specials/SpecialsClient";
import { Bars, MonthBars, shown, unitLabel } from "@/components/charts";
import { Card, Chevron, Empty, Note, PageHeader, Row, Section, SignPrice, StoreIcon } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { formatCents } from "@/core/prices";
import { findLogo } from "@/core/store-icons";
import { getStoreLogos } from "@/server/flyers";
import { getReport } from "@/server/reports";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pct = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(Math.abs(x) < 0.1 ? 1 : 0)}%`;

export default async function ReportsPage() {
  const settings = await getSettings();
  const [r, logos] = await Promise.all([getReport(settings), getStoreLogos()]);
  const logo = (s: string) => <StoreIcon name={s} logo={findLogo(logos, s)} size="sm" />;
  const monthName = MONTH_NAMES[Number(r.thisMonth.month.slice(5)) - 1];
  const vsLast = r.lastMonth.cents ? r.thisMonth.cents / r.lastMonth.cents - 1 : null;

  if (r.counted + r.uncounted === 0) {
    return (
      <>
        <PageHeader back="/items" title="Reports" />
        <Empty>Reports fill in as you log what you pay. Log a few prices and come back.</Empty>
      </>
    );
  }

  return (
    <>
      <PageHeader back="/items" eyebrow="What you spend, save and pay over time" title="Reports">
        <div className="mt-4 flex items-end gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-bold">Spent in {monthName}</h2>
            <p className="mt-1 text-tag">
              <SignPrice text={formatCents(r.thisMonth.cents)} className="text-[52px] leading-[0.95]" />
            </p>
          </div>
          <div className="narrow shrink-0 pb-1 text-right text-[14px] leading-snug text-brand-soft">
            <p>
              last month <b className="text-white">{formatCents(r.lastMonth.cents)}</b>
            </p>
            <p>
              average <b className="text-white">{formatCents(r.monthlyAverage)}</b>/mo
            </p>
          </div>
        </div>
        {vsLast !== null && r.thisMonth.cents > 0 && (
          <p className="mt-2 text-[14px] text-brand-soft">
            {pct(vsLast)} on last month so far ({r.today.slice(8)} days in)
          </p>
        )}
      </PageHeader>

      <Section title="Spending by month">
        <Card className="p-4">
          <MonthBars months={r.months} />
          <p className="mt-3 text-[14px] leading-snug text-muted">
            {formatCents(r.yearCents)} in the last 12 months, from {r.counted} logged prices.
            {r.uncounted > 0 && ` ${r.uncounted} logged as a price per kg or lb without a weight aren't counted.`}
          </p>
        </Card>
      </Section>

      <Section title="Saved">
        <div className="grid grid-cols-2 gap-3">
          <Card className="p-4">
            <p className="text-[14px] font-bold text-muted">On specials</p>
            <p className="mt-1 text-good">
              <SignPrice text={formatCents(r.specials.cents)} className="text-[34px] leading-none" />
            </p>
            <p className="mt-1.5 text-[13.5px] leading-snug text-muted">
              {r.specials.count ? `${r.specials.count} sale buys vs your usual price` : "Tick “sale” when you log a special to count it"}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-[14px] font-bold text-muted">Trips vs cheapest</p>
            {r.trips.count ? (
              <>
                <p className={`mt-1 ${r.trips.paid <= r.trips.cheapest ? "text-good" : "text-ink"}`}>
                  <SignPrice text={formatCents(Math.abs(r.trips.paid - r.trips.cheapest))} className="text-[34px] leading-none" />
                </p>
                <p className="mt-1.5 text-[13.5px] leading-snug text-muted">
                  {r.trips.paid <= r.trips.cheapest ? "under" : "over"} buying everything where it was cheapest ({r.trips.count} items)
                </p>
              </>
            ) : (
              <p className="mt-1.5 text-[13.5px] leading-snug text-muted">Log what you paid off the shopping list to see this</p>
            )}
          </Card>
        </div>
        <Link href="/trips" className="mt-3 flex min-h-11 items-center justify-between rounded-[20px] border border-line bg-card px-4 text-[15px] font-semibold shadow-card active:bg-chip">
          Every trip, paid vs the cheapest <Chevron />
        </Link>
      </Section>

      <Section title="Your inflation">
        <Card className="p-4">
          <div className="grid grid-cols-3 gap-2">
            {r.inflation.map((i) => (
              <div key={i.months} className="rounded-2xl bg-chip px-2 py-3 text-center">
                <p className={`price text-[26px] leading-none ${!i.change ? "text-muted" : i.change.pct > 0.005 ? "text-bad" : i.change.pct < -0.005 ? "text-good" : ""}`}>
                  {i.change ? pct(i.change.pct) : "—"}
                </p>
                <p className="mt-1.5 text-[13px] text-muted">vs {i.months} months ago</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[14px] leading-snug text-muted">
            The same things you buy, at regular prices, now against back then. Bigger spends count more.
            {r.inflation.every((i) => !i.change)
              ? " It needs at least two items you've logged months apart, so it fills in over time."
              : ` Based on ${Math.max(...r.inflation.map((i) => i.change?.items ?? 0))} items.`}
          </p>
        </Card>
      </Section>

      {(r.up.length > 0 || r.down.length > 0) && (
        <Section title="Biggest price changes">
          <Card>
            {[...r.up, ...r.down].map((m) => (
              <Row key={m.productId} href={`/items/${m.productId}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-bold">{m.name}</span>
                  <span className="text-[13.5px] text-muted">
                    {m.trend.storeName && `at ${m.trend.storeName}, `}since {formatDate(m.trend.since)}
                  </span>
                </span>
                <span className={`narrow shrink-0 rounded-lg px-2 py-0.5 text-[15px] font-extrabold ${m.trend.pct > 0 ? "bg-bad-bg text-bad" : "bg-good-bg text-good"}`}>{pct(m.trend.pct)}</span>
                <Chevron />
              </Row>
            ))}
          </Card>
        </Section>
      )}

      {r.cheapestAt.length > 0 && (
        <Section title="Cheapest this week for what you buy">
          <Card>
            {r.cheapestAt.map((c) => (
              <div key={c.store} className="flex gap-3 border-line px-4 py-3 [&:not(:first-child)]:border-t">
                <StoreIcon name={c.store} logo={findLogo(logos, c.store)} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-bold">
                    {c.store} <span className="font-medium text-muted">· {c.names.length}</span>
                  </p>
                  <p className="text-[14px] leading-snug text-muted">{c.names.join(", ")}</p>
                </div>
              </div>
            ))}
          </Card>
          <p className="mt-2 text-[13.5px] leading-snug text-muted">This week&apos;s best special or your usual price, whichever is lower.</p>
        </Section>
      )}

      {r.due.length > 0 && (
        <Section title={`Due to buy · ${r.due.length}`}>
          <Card>
            {r.due.map((d) => (
              <div key={d.productId} className="flex items-center gap-3 border-line px-4 py-3 [&:not(:first-child)]:border-t">
                <Link href={`/items/${d.productId}`} className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-bold">{d.name}</span>
                  <span className="text-[13.5px] text-muted">
                    every ~{d.rhythm.everyDays} days · last {formatDate(d.rhythm.last)}
                    {d.rhythm.overdue && <b className="text-bad"> · due</b>}
                  </span>
                </Link>
                <AddButton name={d.name} onList={d.onList} />
              </div>
            ))}
          </Card>
          <p className="mt-2 text-[13.5px] leading-snug text-muted">Going by how often you&apos;ve bought each one.</p>
        </Section>
      )}

      {r.timing.length > 0 && (
        <Section title="When to stock up">
          <Card>
            {r.timing.map((s) => (
              <Row key={s.productId} href={`/items/${s.productId}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-bold">{s.name}</span>
                  <span className="text-[14px] leading-snug text-muted">
                    On special {s.rhythm!.onSpecial} of {s.rhythm!.weeks} weeks{s.rhythm!.usualStore && `, mostly ${s.rhythm!.usualStore}`}
                    {s.rhythm!.lowEveryWeeks && s.rhythm!.low && (
                      <>
                        {" "}
                        · lowest ({formatCents(shown(s.rhythm!.low.unitCents, s.kind, settings.unitPref))}
                        {unitLabel(s.kind, settings.unitPref)}) about every {s.rhythm!.lowEveryWeeks} weeks
                      </>
                    )}
                  </span>
                </span>
                <Chevron />
              </Row>
            ))}
          </Card>
          <p className="mt-2 text-[13.5px] leading-snug text-muted">From the weekly flyers the app has saved, for what you spend the most on.</p>
        </Section>
      )}

      {r.byStore.length > 0 && (
        <Section title="By store · 12 months">
          <Card className="p-4">
            <Bars rows={r.byStore.map((s) => ({ key: s.key, label: s.key, cents: s.cents, icon: logo(s.key) }))} />
          </Card>
        </Section>
      )}

      {r.byCategory.length > 0 && (
        <Section title="By category · 12 months">
          <Card className="p-4">
            <Bars rows={r.byCategory.map((s) => ({ key: s.key, label: s.key, cents: s.cents }))} />
          </Card>
        </Section>
      )}

      {r.topItems.length > 0 && (
        <Section title="Top items · 12 months">
          <Card className="p-4">
            <Bars rows={r.topItems.map((s) => ({ key: s.key, label: s.name, cents: s.cents, href: `/items/${s.productId}` }))} />
          </Card>
        </Section>
      )}

      {r.firstMonth && (
        <Note>
          Everything here comes from the prices you log (since {MONTH_NAMES[Number(r.firstMonth.slice(5)) - 1]} {r.firstMonth.slice(0, 4)}) and the
          flyers the app saves each week, so it gets more useful the more you log.
        </Note>
      )}
    </>
  );
}
