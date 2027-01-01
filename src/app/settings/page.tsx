import { AwayTag, BTN, BTN_SECONDARY, Card, PageHeader, Row, Section, StoreIcon } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { findLogo } from "@/core/store-icons";
import { latestAutoBackup } from "@/server/auto-backup";
import { flyerStatus, getStoreLogos } from "@/server/flyers";
import { getCounts, getStores } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { setUnitPreference } from "./actions";
import { FlyerStores, PostalCodeForm, RestorePanel, StoreEditor, VerdictForm } from "./SettingsClient";
import ImportPanel from "./ImportPanel";
import PushToggle from "./PushToggle";
import { RefreshButton, WhileFetching } from "../specials/SpecialsClient";

export default async function SettingsPage() {
  const [settings, stores, counts, flyers, logos, safety] = await Promise.all([getSettings(), getStores(), getCounts(), flyerStatus(), getStoreLogos(), latestAutoBackup()]);
  const hasData = counts.products + counts.prices + counts.listItems > 0;

  return (
    <>
      <PageHeader eyebrow="Household" title="Settings" />

      <Section title="Show weight prices">
        <Card>
          <form action={setUnitPreference} className="grid grid-cols-2 gap-1 p-1.5">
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
                  className={`rounded-2xl px-3.5 py-3 text-left ${on ? "bg-brand text-white" : "text-ink active:bg-chip"}`}
                >
                  <span className="block text-[16px] font-bold">{label}</span>
                  <span className={`narrow block text-[14px] ${on ? "text-brand-soft" : "text-muted"}`}>{example}</span>
                </button>
              );
            })}
          </form>
        </Card>
      </Section>

      <Section title="Good price or not">
        <Card className="px-4 py-3">
          <VerdictForm windowMonths={settings.verdict.windowMonths} sameBand={settings.verdict.sameBand} />
        </Card>
      </Section>

      <Section title="Notifications">
        <Card className="px-4 py-3">
          <PushToggle />
        </Card>
      </Section>

      <Section title="Flyers" aside={<RefreshButton />}>
        <Card className="space-y-3 px-4 py-3">
          <p className="text-[14px] text-muted">
            Week of {formatDate(flyers.weekStart)}: {flyers.items} flyer items from {flyers.searches} searches
            {flyers.failedSearches > 0 && `, ${flyers.failedSearches} failed`}.
            {flyers.lastFetched && ` Last fetched ${new Date(flyers.lastFetched).toLocaleString("en-CA", { timeZone: "America/Toronto", weekday: "short", hour: "numeric", minute: "2-digit" })}.`}{" "}
            New flyers are fetched automatically on Thursday morning.
          </p>
          {flyers.fetching && (
            <p className="text-[14px] font-semibold">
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
        <p className="mb-2 text-[14px] leading-snug text-muted">
          Mark a store <b>out of town</b> (Edit) if you only shopped there on a trip, like Kitchener. Its prices stay
          as a record and still get a good/bad tag, but they never become your usual price and the app never sends
          you there in &ldquo;Where to buy this week&rdquo;.
        </p>
        <Card>
          {stores.map((s) => (
            <Row key={s.id} className="flex-wrap">
              <StoreIcon name={s.name} logo={findLogo(logos, s.name)} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px] font-bold">
                  {s.name}
                  {!s.local && <AwayTag />}
                </p>
                <p className="text-[14px] text-muted">{s.prices === 0 ? "no prices yet" : `${s.prices} price${s.prices === 1 ? "" : "s"}`}</p>
              </div>
              <StoreEditor store={s} others={stores.filter((o) => o.id !== s.id).map((o) => ({ id: o.id, name: o.name }))} />
            </Row>
          ))}
          {stores.length === 0 && <p className="px-4 py-4 text-[14px] text-muted">No stores yet. They&apos;re added when you log a price.</p>}
        </Card>
      </Section>

      <Section title="Backup">
        <Card>
          <p className="border-b border-line px-4 py-3 text-[14px] text-muted">
            {counts.products} items · {counts.prices} prices · {counts.stores} stores · {counts.listItems} on the shopping list
          </p>
          <div className="grid grid-cols-2 gap-2 px-4 pt-3">
            <a href="/api/export/json" className={BTN}>
              Download backup
            </a>
            <a href="/api/export/csv" className={BTN_SECONDARY}>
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
