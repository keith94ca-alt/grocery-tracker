import Link from "next/link";
import { formatDate } from "@/core/dates";
import { formatCents } from "@/core/prices";
import { formatAmount } from "@/core/quantity";
import type { TripEstimate } from "@/core/trip";
import type { TripSummary } from "@/server/list";
import type { TripView } from "@/server/trips";
import { Card, SignPrice, StoreIcon } from "./ui";

const SOURCE = { special: "on special", usual: "usual price", last: "last paid" } as const;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "+$6.25" / "−$2.00" / "the same" */
export function diffText(cents: number): string {
  return cents === 0 ? "the same" : `${cents > 0 ? "+" : "−"}${formatCents(Math.abs(cents))}`;
}

/** What the list should cost with everything bought where it's cheapest right now. */
export function EstimateCard({ estimate: e, logo, waiting }: { estimate: TripEstimate; logo: (store: string) => string | null; waiting: boolean }) {
  const total = e.picks.length + e.unpriced.length;
  if (total === 0) return null;
  const noPrice = e.unpriced.filter((u) => u.why === "no price").map((u) => u.name);
  const noAmount = e.unpriced.filter((u) => u.why === "no amount").map((u) => u.name);
  return (
    <details className="group mt-3">
      <summary className="flex cursor-pointer list-none items-end gap-3 [&::-webkit-details-marker]:hidden">
        <span className="text-[52px] leading-[0.95] text-tag">
          {e.picks.length ? <SignPrice text={formatCents(e.cents)} /> : "—"}
          {e.picks.length > 0 && e.unpriced.length > 0 && <span className="price align-[0.38em] text-[0.6em]">+</span>}
        </span>
        <span className="min-w-0 flex-1 pb-0.5">
          <span className="block text-[15px] font-bold">Projected total</span>
          <span className="block text-[13.5px] leading-snug text-brand-soft">
            {e.unpriced.length > 0 ? `${e.picks.length} of ${total} items priced` : `All ${plural(total, "item")}`}
            {e.stores > 1 && ` · cheapest at ${e.stores} stores`}
            {waiting && " · updating…"}
          </span>
        </span>
        <span className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
          <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </summary>
      <div className="mt-3 rounded-[20px] bg-card px-4 py-3 text-[15px] text-ink">
        {e.oneStore && (
          <p className="mb-2 rounded-xl bg-chip px-3 py-2.5 text-[14px] leading-snug">
            <b>One stop:</b> {e.oneStore.storeName} has {e.oneStore.items === e.picks.length ? `all ${e.picks.length}` : `${e.oneStore.items} of the ${e.picks.length}`} priced items for <b>{formatCents(e.oneStore.cents)}</b>
            {e.oneStore.cents > e.oneStore.splitCents ? `, ${formatCents(e.oneStore.cents - e.oneStore.splitCents)} more than buying ${e.oneStore.items === 1 ? "it" : "those"} where ${e.oneStore.items === 1 ? "it's" : "they're"} cheapest.` : ", the cheapest price for each."}
          </p>
        )}
        <ul>
          {e.picks.map((p) => (
            <li key={p.name} className="flex items-center gap-2.5 py-1.5">
              <StoreIcon name={p.storeName} logo={logo(p.storeName)} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">
                  {p.name}
                  {(p.amount.unit !== "each" || p.amount.quantity > 1) && <span className="font-normal text-muted"> · {p.amount.unit === "each" ? `×${p.amount.quantity}` : formatAmount(p.amount)}</span>}
                </span>
                <span className="block truncate text-[13px] text-muted">
                  {p.storeName}, {SOURCE[p.source]}
                </span>
              </span>
              <span className="price shrink-0 text-[18px]">{formatCents(p.cents)}</span>
            </li>
          ))}
        </ul>
        {noAmount.length > 0 && <p className="mt-1.5 leading-snug text-muted">Set a weight to include: {noAmount.join(", ")}.</p>}
        {noPrice.length > 0 && <p className="mt-1.5 leading-snug text-muted">No price known yet: {noPrice.join(", ")}.</p>}
      </div>
    </details>
  );
}

export function LastTripLink({ trip }: { trip: TripSummary }) {
  return (
    <Link href="/trips" className="mb-5 flex min-h-14 items-center justify-between gap-3 rounded-[20px] border border-line bg-card px-4 py-2 text-[14px] shadow-card active:bg-chip">
      <span className="text-muted">Last trip, {formatDate(trip.date)}</span>
      <span>
        <b className="price text-[18px]">{formatCents(trip.cents)}</b>
        {trip.diffCents !== null && <span className="text-muted"> · {diffText(trip.diffCents)} vs cheapest</span>}
      </span>
    </Link>
  );
}

/** One trip: paid, what the cheapest places would have charged, and where the difference went. */
export function TripCard({ trip, title }: { trip: TripView; title: string }) {
  const { compared: c } = trip;
  const diff = c.cents - c.expectedCents;
  return (
    <Card className="mb-4">
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[19px] font-bold tracking-tight">{title}</h2>
          <SignPrice text={formatCents(trip.cents)} className="text-[34px] leading-none" />
        </div>
        {c.items > 0 && (
          <p className="mt-1.5 text-[14px] leading-snug text-muted">
            {diff === 0 ? (
              <>Exactly the cheapest price{c.items === 1 ? "" : "s"} we knew of.</>
            ) : (
              <>
                <b className="font-semibold text-ink">
                  {formatCents(Math.abs(diff))} {diff > 0 ? "more" : "less"}
                </b>{" "}
                than buying everything where it was cheapest ({formatCents(c.expectedCents)}).
              </>
            )}
            {c.items < trip.items.length && ` Compared over ${c.items} of ${trip.items.length} items; the rest had no projection.`}
          </p>
        )}
      </div>
      <ul className="border-t border-line px-4 py-1.5 text-[15px]">
        {trip.items.map((i) => {
          const d = i.expectedCents === null ? null : i.cents - i.expectedCents;
          return (
            <li key={i.priceId}>
              <Link href={`/items/${i.productId}`} className="flex min-h-13 items-center gap-3 py-1.5 active:opacity-70">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{i.name}</span>
                  <span className="block truncate text-[13px] text-muted">
                    {i.storeName}
                    {d !== null && d > 0 && i.expectedStore && `, ${formatCents(i.expectedCents!)} at ${i.expectedStore}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="price block text-[18px]">{formatCents(i.cents)}</span>
                  <span className={`block text-[13px] font-semibold ${d === null || d === 0 ? "text-muted" : d > 0 ? "text-bad" : "text-good"}`}>{d === null ? "not compared" : d === 0 ? "cheapest" : diffText(d)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
