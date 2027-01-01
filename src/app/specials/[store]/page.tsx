import Link from "next/link";
import { BTN_SECONDARY, Card, Empty, Note, PageHeader, Section, StoreIcon } from "@/components/ui";
import { formatDate, specialEnds } from "@/core/dates";
import { findLogo } from "@/core/store-icons";
import { getStoreLogos } from "@/server/flyers";
import { getSettings } from "@/server/settings";
import { getManualStoreFlyer } from "@/server/manual-flyers";
import { getStoreSpecials } from "@/server/specials";
import { type StoreFlyer, getStoreFlyer } from "@/server/store-flyer";
import { DealCard, SpecialsItem } from "../cards";
import StoreFlyerGrid from "../StoreFlyerGrid";

export const dynamic = "force-dynamic";

/** One store's specials this week: what we buy first, then the whole flyer. */
export default async function StoreSpecialsPage({ params }: { params: Promise<{ store: string }> }) {
  const storeName = decodeURIComponent((await params).store).slice(0, 100);
  const settings = await getSettings();
  const [ours, logos, manual] = await Promise.all([getStoreSpecials(storeName, settings), getStoreLogos(), getManualStoreFlyer(storeName)]);
  // Stores that aren't on Flipp have their flyer posted to the app instead.
  const flyer =
    manual ?? (await getStoreFlyer(storeName, settings.postalCode).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e)))));
  const name = flyer instanceof Error || !flyer ? storeName : flyer.storeName;
  const logo = findLogo(logos, storeName) ?? ((flyer && !(flyer instanceof Error) && flyer.logo) || null);
  const pref = settings.unitPref;
  const good = ours.filter((r) => r.best.judgement.verdict === "good");
  const rest = ours.filter((r) => r.best.judgement.verdict !== "good");

  return (
    <>
      <PageHeader back="/specials" icon={<StoreIcon name={name} logo={logo} size="lg" />} eyebrow={flyer && !(flyer instanceof Error) ? validity(flyer) : "This week's flyer"} title={name} />

      {ours.length > 0 && (
        <Section title={`Things you buy · ${ours.length}`}>
          {good.length > 0 && (
            <div className="mb-3 grid grid-cols-2 gap-3">
              {good.map((r, i) => (
                <DealCard key={r.productId} row={r} pref={pref} feature={i === 0 || (i === good.length - 1 && good.length % 2 === 0)} />
              ))}
            </div>
          )}
          {rest.length > 0 && (
            <Card>
              {rest.map((r) => (
                <SpecialsItem key={r.productId} row={r} pref={pref} />
              ))}
            </Card>
          )}
        </Section>
      )}

      <Section title={flyer && !(flyer instanceof Error) ? `Whole flyer · ${flyer.items.length}` : "Whole flyer"}>
        {flyer instanceof Error ? (
          <Note tone="bad">Couldn&apos;t load the flyer from Flipp just now. Try again in a minute.</Note>
        ) : !flyer ? (
          <Empty>{name} has no flyer near {settings.postalCode.slice(0, 3)} this week.</Empty>
        ) : (
          <>
            {manual?.flyerUrl && (
              <a href={manual.flyerUrl} target="_blank" rel="noreferrer" className={`${BTN_SECONDARY} mb-3 w-full`}>
                See the flyer itself ↗
              </a>
            )}
            <StoreFlyerGrid items={flyer.items} storeName={name} storeLogo={logo} />
          </>
        )}
      </Section>
      <p className="mt-2 text-[13.5px] leading-snug text-muted">
        {manual
          ? `${name} isn't on Flipp: its flyer is read from the store's website each week. Check a price against the flyer itself before a special trip.`
          : "Tap a photo to see it bigger and open it in Flipp."} <Link href="/specials" className="underline underline-offset-2">All stores</Link>
      </p>
    </>
  );
}

function validity(f: StoreFlyer): string {
  const end = f.flyers.map((x) => x.validTo).sort()[0]!;
  const start = f.flyers.map((x) => x.validFrom).sort()[0]!;
  return `${formatDate(start.slice(0, 10))} – ${formatDate(end.slice(0, 10))} · ${specialEnds(end)}`;
}
