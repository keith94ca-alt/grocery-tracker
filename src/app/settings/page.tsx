import { AwayTag, Card, PageHeader, Row, Section, StoreIcon } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { findLogo } from "@/core/store-icons";
import { latestAutoBackup } from "@/server/auto-backup";
import { flyerStatus, getStoreLogos } from "@/server/flyers";
import { getCounts, getStores } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { setUnitPreference, setVerdictSettings } from "./actions";
import { FlyerStores, PostalCodeForm, RestorePanel, StoreEditor } from "./SettingsClient";
import ImportPanel from "./ImportPanel";
import { RefreshButton, WhileFetching } from "../specials/SpecialsClient";

const WINDOWS = [3, 6, 12, 24];
const BANDS = [0.03, 0.05, 0.1];

export default async function SettingsPage() {
  const [settings, stores, counts, flyers, logos, safety] = await Promise.all([getSettings(), getStores(), getCounts(), flyerStatus(), getStoreLogos(), latestAutoBackup()]);
  const hasData = counts.products + counts.prices + counts.listItems > 0;

  return (
    <>
      <PageHeader eyebrow="Household" title="Settings" />

      <Section title="Show weight prices">
        <Card>
          <form action={setUnitPreference} className="grid grid-cols-2 gap-1 p-1">
            {(
              [
                ["metric", "kg first", "$9.90/kg ($4.49/lb)"],
                ["imperial", "lb first", "$4.49/lb ($9.90/kg)"],
              ] as const
            ).map(([value, label, example]) => {
              const on = settings.unitPref === value;
              return (
                <button
                  key={value}
                  name="unitPref"
                  value={value}
                  aria-pressed={on}
                  className={`rounded-xl px-3 py-2.5 text-left ${on ? "bg-ink text-white" : "text-ink active:bg-chip"}`}
                >
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className={`block text-[11px] ${on ? "text-white/70" : "text-muted"}`}>{example}</span>
                </button>
              );
            })}
          </form>
        </Card>
      </Section>

      <Section title="Good price or not">
        <Card className="px-4 py-3">
          <form action={setVerdictSettings} className="space-y-3 text-[14px]">
            <label className="flex items-center justify-between gap-3">
              <span>Usual price = lowest regular price paid in the last</span>
              <select name="windowMonths" defaultValue={settings.verdict.windowMonths} className="h-9 rounded-lg border border-line bg-card px-2">
                {WINDOWS.map((m) => (
                  <option key={m} value={m}>
                    {m} months
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center justify-between gap-3">
              <span>&quot;About the same&quot; means within</span>
              <select name="sameBand" defaultValue={settings.verdict.sameBand} className="h-9 rounded-lg border border-line bg-card px-2">
                {BANDS.map((b) => (
                  <option key={b} value={b}>
                    ±{Math.round(b * 100)}%
                  </option>
                ))}
              </select>
            </label>
            <button className="h-9 w-full rounded-lg bg-chip text-[13px] font-semibold">Save</button>
          </form>
        </Card>
      </Section>

      <Section title="Flyers" aside={<RefreshButton />}>
        <Card className="space-y-3 px-4 py-3">
          <p className="text-[13px] text-muted">
            Week of {formatDate(flyers.weekStart)}: {flyers.items} flyer items from {flyers.searches} searches
            {flyers.failedSearches > 0 && `, ${flyers.failedSearches} failed`}.
            {flyers.lastFetched && ` Last fetched ${new Date(flyers.lastFetched).toLocaleString("en-CA", { timeZone: "America/Toronto", weekday: "short", hour: "numeric", minute: "2-digit" })}.`}{" "}
            New flyers are fetched automatically on Thursday morning.
          </p>
          {flyers.fetching && (
            <p className="text-[13px] font-semibold">
              <WhileFetching />
              Fetching flyers for {flyers.postalCode.slice(0, 3)} {flyers.postalCode.slice(3)}…
            </p>
          )}
          <PostalCodeForm current={settings.postalCode} />
          <FlyerStores
            key={flyers.included.join("|")}
            merchants={flyers.merchants.map((m) => ({ name: m, logo: findLogo(logos, m) }))}
            included={flyers.included}
            custom={settings.flyerStores !== null}
          />
        </Card>
      </Section>

      <Section title="Stores">
        <p className="mb-2 text-[12px] leading-snug text-muted">
          Mark a store <b>out of town</b> (Edit) if you only shopped there on a trip, like Kitchener. Its prices stay
          as a record and still get a good/bad tag, but they never become your usual price and the app never sends
          you there in &ldquo;Where to buy this week&rdquo;.
        </p>
        <Card>
          {stores.map((s) => (
            <Row key={s.id} className="flex-wrap">
              <StoreIcon name={s.name} logo={findLogo(logos, s.name)} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {s.name}
                  {!s.local && <AwayTag />}
                </p>
                <p className="text-[12px] text-muted">{s.prices === 0 ? "no prices yet" : `${s.prices} price${s.prices === 1 ? "" : "s"}`}</p>
              </div>
              <StoreEditor store={s} others={stores.filter((o) => o.id !== s.id).map((o) => ({ id: o.id, name: o.name }))} />
            </Row>
          ))}
          {stores.length === 0 && <p className="px-4 py-4 text-[13px] text-muted">No stores yet. They&apos;re added when you log a price.</p>}
        </Card>
      </Section>

      <Section title="Backup">
        <Card>
          <p className="border-b border-line px-4 py-3 text-[13px] text-muted">
            {counts.products} items · {counts.prices} prices · {counts.stores} stores · {counts.listItems} on the shopping list
          </p>
          <div className="grid grid-cols-2 gap-2 px-4 pt-3">
            <a href="/api/export/json" className="flex h-11 items-center justify-center rounded-xl bg-ink text-sm font-semibold text-white">
              Download backup
            </a>
            <a href="/api/export/csv" className="flex h-11 items-center justify-center rounded-xl border border-line text-sm font-semibold">
              Prices as CSV
            </a>
          </div>
          <RestorePanel
            now={counts}
            last={
              safety && {
                when: safety.savedAt.toLocaleString("en-CA", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
                products: safety.backup.products.length,
                prices: safety.backup.prices.length,
                stores: safety.backup.stores.length,
                listItems: safety.backup.listItems.length,
              }
            }
          />
        </Card>
      </Section>

      <Section title="Move over from v1">
        <Card>
          <ImportPanel hasData={hasData} />
        </Card>
      </Section>
    </>
  );
}
