import { Card, PageHeader, Row, Section } from "@/components/ui";
import { getCounts, getStores } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { setStoreLocal, setUnitPreference } from "./actions";
import ImportPanel from "./ImportPanel";

export default async function SettingsPage() {
  const [settings, stores, counts] = await Promise.all([getSettings(), getStores(), getCounts()]);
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

      <Section title="Stores">
        <p className="mb-2 text-[12px] leading-snug text-muted">
          Switch a store to <b>away</b> if it isn&apos;t somewhere you normally shop (e.g. while visiting Kitchener).
          Its prices stay as a record and are compared with your usual prices, but never become your usual price.
        </p>
        <Card>
          {stores.map((s) => (
            <Row key={s.id}>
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
            </Row>
          ))}
          {stores.length === 0 && <p className="px-4 py-4 text-[13px] text-muted">No stores yet.</p>}
        </Card>
      </Section>

      <Section title="Data">
        <Card>
          <p className="border-b border-line px-4 py-3 text-[13px] text-muted">
            {counts.products} items · {counts.prices} prices · {counts.stores} stores · {counts.listItems} on the list
          </p>
          <ImportPanel hasData={hasData} />
        </Card>
      </Section>
    </>
  );
}
