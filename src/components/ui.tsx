import Link from "next/link";
import { type NormalizedPrice, type UnitPreference, formatUnitPrice } from "@/core/prices";
import { type Verdict, formatDelta } from "@/core/verdict";

export function PageHeader({ eyebrow, title, right }: { eyebrow?: React.ReactNode; title: string; right?: React.ReactNode }) {
  return (
    <header className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">{eyebrow}</p>}
        <h1 className="truncate text-[26px] font-bold leading-tight tracking-tight">{title}</h1>
      </div>
      {right}
    </header>
  );
}

export function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="mb-5">
      <div className="mb-1.5 flex items-baseline justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`overflow-hidden rounded-2xl border border-line bg-card ${className}`}>{children}</div>;
}

/** A card row; rows inside a Card get dividers. */
export function Row({ children, href, className = "" }: { children: React.ReactNode; href?: string; className?: string }) {
  const cls = `flex min-h-14 items-center gap-3 px-4 py-3 border-line [&:not(:first-child)]:border-t ${className}`;
  return href ? (
    <Link href={href} className={`${cls} active:bg-chip`}>
      {children}
    </Link>
  ) : (
    <div className={cls}>{children}</div>
  );
}

export function Chevron() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const VERDICT_STYLE: Record<Verdict, string> = {
  good: "bg-good-bg text-good",
  same: "bg-mid-bg text-mid",
  skip: "bg-bad-bg text-bad",
  unknown: "bg-chip text-muted",
  new: "bg-chip text-muted",
};

/** Good −48% / ≈ / Skip +34% / ? / New */
export function VerdictPill({ verdict, delta }: { verdict: Verdict; delta: number | null }) {
  const label =
    verdict === "unknown"
      ? "?"
      : verdict === "new"
        ? "New"
        : verdict === "same"
          ? `≈ ${delta !== null ? formatDelta(delta) : ""}`.trim()
          : delta !== null
            ? formatDelta(delta)
            : verdict;
  const title = {
    good: "Cheaper than you usually pay",
    same: "About what you usually pay",
    skip: "More than you usually pay",
    unknown: "Can't compare: different units and no pack size",
    new: "No regular price paid yet",
  }[verdict];
  return (
    <span title={title} className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${VERDICT_STYLE[verdict]}`}>
      {label}
    </span>
  );
}

/** "$9.90/kg ($4.49/lb)": metric first unless the household flips it. */
export function UnitPrice({ price, pref, size = "md" }: { price: NormalizedPrice; pref: UnitPreference; size?: "md" | "lg" }) {
  const f = formatUnitPrice(price, pref);
  return (
    <span className="whitespace-nowrap">
      <span className={size === "lg" ? "text-3xl font-bold tracking-tight" : "font-semibold"}>{f.primary}</span>
      {f.secondary && <span className={`ml-1 text-muted ${size === "lg" ? "text-base" : "text-[12px]"}`}>({f.secondary})</span>}
    </span>
  );
}

export function AwayTag() {
  return (
    <span title="Not a local store: kept as a record, never used as your usual price" className="ml-1.5 rounded bg-chip px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted">
      away
    </span>
  );
}

export function SaleTag() {
  return <span className="ml-1.5 rounded bg-tag px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-ink">sale</span>;
}

export const BTN =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-ink px-4 text-sm font-semibold text-white active:opacity-80 disabled:opacity-50";
export const BTN_SECONDARY =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-card px-4 text-sm font-semibold text-ink active:bg-chip disabled:opacity-50";
export const BTN_SMALL =
  "inline-flex h-8 items-center justify-center rounded-full bg-chip px-3 text-[12px] font-semibold text-ink active:opacity-70 disabled:opacity-50";
export const INPUT =
  "h-11 w-full rounded-xl border border-line bg-card px-3 text-[16px] outline-none placeholder:text-muted/70 focus:border-ink";
export const LABEL = "mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-muted";

export function Note({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "bad" | "good" }) {
  const cls = { muted: "bg-chip text-muted", bad: "bg-bad-bg text-bad", good: "bg-good-bg text-good" }[tone];
  return <p className={`rounded-xl px-3 py-2 text-[13px] leading-snug ${cls}`}>{children}</p>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">{children}</p>;
}
