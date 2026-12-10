import { Card, PageHeader, Row, Section, StoreIcon } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { findLogo } from "@/core/store-icons";
import { flyerStatus, getStoreLogos } from "@/server/flyers";
import { getCounts, getStores } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { setStoreLocal, setUnitPreference, setVerdictSettings } from "./actions";
import { FlyerStores, PostalCodeForm, RestorePanel, StoreEditor } from "./SettingsClient";
import ImportPanel from "./ImportPanel";
import { RefreshButton } from "../specials/SpecialsClient";

const WINDOWS = [3, 6, 12, 24];
const BANDS = [0.03, 0.05, 0.1];

export default async function SettingsPage() {
  const [settings, stores, counts, flyers, logos] = await Promise.all([getSettings(), getStores(), getCounts(), flyerStatus(), getStoreLogos()]);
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
          <PostalCodeForm current={settings.postalCode} />
          <FlyerStores
            merchants={flyers.merchants.map((m) => ({ name: m, logo: findLogo(logos, m) }))}
            included={flyers.included}
            custom={settings.flyerStores !== null}
          />
        </Card>
      </Section>

      <Section title="Stores">
        <p className="mb-2 text-[12px] leading-snug text-muted">
          Switch a store to <b>away</b> if it isn&apos;t somewhere you normally shop (e.g. while visiting Kitchener).
          Its prices stay as a record and are compared with your usual prices, but never become your usual price.
        </p>
        <Card>
          {stores.map((s) => (
            <Row key={s.id} className="flex-wrap">
              <StoreIcon name={s.name} logo={findLogo(logos, s.name)} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{s.name}</p>
                <p className="text-[12px] text-muted">{s.prices === 0 ? "no prices yet" : `${s.prices} price${s.prices === 1 ? "" : "s"}`}</p>
              </div>
              <form action={setStoreLocal}>
                <input type="hidden" name="storeId" value={s.id} />
                <input type="hidden" name="local" value={String(!s.local)} />
                <button
                  aria-label={`${s.name}: ${s.local ? "local" : "away"}. Tap to switch.`}
                  className={`h-8 min-w-16 rounded-full px-3 text-[12px] font-semibold ${s.local ? "bg-ink text-white" : "bg-chip text-muted"}`}
                >
                  {s.local ? "Local" : "Away"}
                </button>
              </form>
              <StoreEditor store={s} others={stores.filter((o) => o.id !== s.id).map((o) => ({ id: o.id, name: o.name }))} />
            </Row>
          ))}
          {stores.length === 0 && <p className="px-4 py-4 text-[13px] text-muted">No stores yet. They&apos;re added when you log a price.</p>}
        </Card>
      </Section>

      <Section title="Backup">
        <Card>
          <p className="border-b border-line px-4 py-3 text-[13px] text-muted">
            {counts.products} items · {counts.prices} prices · {counts.stores} stores · {counts.listItems} on the list
          </p>
          <div className="grid grid-cols-2 gap-2 px-4 pt-3">
            <a href="/api/export/json" className="flex h-11 items-center justify-center rounded-xl bg-ink text-sm font-semibold text-white">
              Download backup
            </a>
            <a href="/api/export/csv" className="flex h-11 items-center justify-center rounded-xl border border-line text-sm font-semibold">
              Prices as CSV
            </a>
          </div>
          <RestorePanel />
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
