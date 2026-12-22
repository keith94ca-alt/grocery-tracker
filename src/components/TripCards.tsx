import Link from "next/link";
import { formatDate } from "@/core/dates";
import { formatCents } from "@/core/prices";
import { formatAmount } from "@/core/quantity";
import type { TripEstimate } from "@/core/trip";
import type { TripSummary } from "@/server/list";
import type { TripView } from "@/server/trips";
import { Card, StoreIcon } from "./ui";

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
    <details className="group mb-5 rounded-2xl border border-line bg-card">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">Projected total</span>
          <span className="block text-[12px] text-muted">
            {e.unpriced.length > 0 ? `${e.picks.length} of ${total} items priced` : `All ${plural(total, "item")}`}
            {e.stores > 1 && ` · cheapest at ${e.stores} stores`}
            {waiting && " · updating…"}
          </span>
        </span>
        <span className="text-[22px] font-bold tracking-tight">{e.picks.length ? `${formatCents(e.cents)}${e.unpriced.length ? "+" : ""}` : "—"}</span>
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="border-t border-line px-4 py-3 text-[13px]">
        {e.oneStore && (
          <p className="mb-2 rounded-xl bg-chip px-3 py-2 leading-snug">
            <b>One stop:</b> {e.oneStore.storeName} has {e.oneStore.items === e.picks.length ? `all ${e.picks.length}` : `${e.oneStore.items} of the ${e.picks.length}`} priced items for <b>{formatCents(e.oneStore.cents)}</b>
            {e.oneStore.cents > e.oneStore.splitCents ? `, ${formatCents(e.oneStore.cents - e.oneStore.splitCents)} more than buying ${e.oneStore.items === 1 ? "it" : "those"} where ${e.oneStore.items === 1 ? "it's" : "they're"} cheapest.` : ", the cheapest price for each."}
          </p>
        )}
        <ul>
          {e.picks.map((p) => (
            <li key={p.name} className="flex items-center gap-2 py-1.5">
              <StoreIcon name={p.storeName} logo={logo(p.storeName)} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">
                  {p.name}
                  {(p.amount.unit !== "each" || p.amount.quantity > 1) && <span className="font-normal text-muted"> · {p.amount.unit === "each" ? `×${p.amount.quantity}` : formatAmount(p.amount)}</span>}
                </span>
                <span className="block truncate text-[12px] text-muted">
                  {p.storeName}, {SOURCE[p.source]}
                </span>
              </span>
              <span className="shrink-0 font-semibold">{formatCents(p.cents)}</span>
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
    <Link href="/trips" className="mb-5 flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-2 text-[13px] active:bg-chip">
      <span className="text-muted">Last trip, {formatDate(trip.date)}</span>
      <span>
        <b className="font-semibold">{formatCents(trip.cents)}</b>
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
      <div className="px-4 pt-3 pb-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[14px] font-semibold">{title}</h2>
          <span className="text-[22px] font-bold tracking-tight">{formatCents(trip.cents)}</span>
        </div>
        {c.items > 0 && (
          <p className="text-[13px] leading-snug text-muted">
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
      <ul className="border-t border-line px-4 py-1.5 text-[13px]">
        {trip.items.map((i) => {
          const d = i.expectedCents === null ? null : i.cents - i.expectedCents;
          return (
            <li key={i.priceId}>
              <Link href={`/items/${i.productId}`} className="flex min-h-11 items-center gap-3 py-1 active:opacity-70">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{i.name}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {i.storeName}
                    {d !== null && d > 0 && i.expectedStore && `, ${formatCents(i.expectedCents!)} at ${i.expectedStore}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-semibold">{formatCents(i.cents)}</span>
                  <span className={`block text-[12px] ${d === null || d === 0 ? "text-muted" : d > 0 ? "text-bad" : "text-good"}`}>{d === null ? "not compared" : d === 0 ? "cheapest" : diffText(d)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
