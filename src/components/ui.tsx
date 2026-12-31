import Link from "next/link";
import BackLink from "./BackLink";
import { type NormalizedPrice, type UnitPreference, formatUnitPrice } from "@/core/prices";
import { formatDate, specialEnds } from "@/core/dates";
import { type HistoryNote, percentOff } from "@/core/flyer-history";
import { formatCents } from "@/core/prices";
import { monogram, monogramTone } from "@/core/store-icons";
import { type Verdict, formatDelta } from "@/core/verdict";

export function PageHeader({ eyebrow, title, right, back }: { eyebrow?: React.ReactNode; title: string; right?: React.ReactNode; /** shows "‹ Back"; where it goes when the app was opened on this page */ back?: string }) {
  return (
    <header className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {back && <BackLink fallback={back} />}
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
export function VerdictPill({ verdict, delta, title: titleOverride }: { verdict: Verdict; delta: number | null; title?: string }) {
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
    <span title={titleOverride ?? title} className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${VERDICT_STYLE[verdict]}`}>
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
    <span title="Out-of-town store: kept as a record, never used as your usual price" className="ml-1.5 whitespace-nowrap rounded bg-chip px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted">
      out of town
    </span>
  );
}

/** "reg $8.99 · 31% off" from the flyer's own regular price. */
export function RegularPrice({ priceCents, regularCents, className = "" }: { priceCents: number; regularCents: number | null | undefined; className?: string }) {
  if (!regularCents) return null;
  const pct = percentOff(priceCents, regularCents);
  return (
    <span className={`whitespace-nowrap text-muted ${className}`}>
      reg {formatCents(regularCents)}
      {pct !== null && <b className="font-semibold text-ink"> · {pct}% off</b>}
    </span>
  );
}

/** This week vs earlier flyers: "Lowest in 6 wks" or "Cheaper on Nov 19: $8.80/kg at FreshCo". */
export function HistoryTag({ note, pref }: { note: HistoryNote; pref: UnitPreference }) {
  if (!note) return null;
  if (note.kind === "lowest") {
    return (
      <span title="No flyer had it cheaper in the weeks the app has seen" className="inline-block whitespace-nowrap rounded bg-tag px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-ink">
        lowest in {note.weeks} wks
      </span>
    );
  }
  return (
    <span title="An earlier week's flyer had it cheaper than this week's best" className="text-muted">
      Cheaper on {formatDate(note.than.weekStart)}: <UnitPrice price={note.than.price} pref={pref} /> at {note.than.storeName}
    </span>
  );
}

export function SaleTag() {
  return <span className="ml-1.5 rounded bg-tag px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-ink">sale</span>;
}

const ICON_SIZE = {
  xs: "h-4 w-4 rounded-[4px] text-[7px]",
  sm: "h-5 w-5 rounded-[5px] text-[8px]",
  md: "h-8 w-8 rounded-lg text-[11px]",
  lg: "h-10 w-10 rounded-[10px] text-[13px]",
} as const;

/**
 * A store's icon: its Flipp logo, or a monogram tile when there isn't one (or
 * it can't load, e.g. offline: the monogram sits underneath the image).
 */
export function StoreIcon({
  name,
  logo,
  size = "sm",
  className = "",
}: {
  name: string;
  logo?: string | null;
  size?: keyof typeof ICON_SIZE;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      style={{ background: monogramTone(name) }}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden align-middle font-bold leading-none tracking-tight text-ink/70 ring-1 ring-black/5 ${ICON_SIZE[size]} ${className}`}
    >
      {monogram(name)}
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element -- Flipp CDN logo; next/image would proxy every one through our server
        <img src={logo} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
      )}
    </span>
  );
}

/** Product photo from the flyer, on white (many are cut straight from the flyer page). */
export function DealPhoto({ src, className = "", children }: { src: string | null; className?: string; children?: React.ReactNode }) {
  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-white ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed Flipp CDN photo, valid for the flyer week
        <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-contain p-1.5" />
      ) : (
        <svg viewBox="0 0 24 24" className="h-1/3 w-1/3 text-line" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
          <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Zm4.5-4.5h.01" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {children}
    </span>
  );
}

export const BTN =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-ink px-4 text-sm font-semibold text-white active:opacity-80 disabled:opacity-50";
export const BTN_SECONDARY =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-card px-4 text-sm font-semibold text-ink active:bg-chip disabled:opacity-50";
export const BTN_SMALL =
  "inline-flex h-8 items-center justify-center rounded-full bg-chip px-3 text-[12px] font-semibold text-ink active:opacity-70 disabled:opacity-50";
/** A small text button with a finger-sized tap area that doesn't push the layout around. */
export const LINK_BUTTON =
  "-my-3 -mr-2 inline-flex h-11 items-center px-2 text-[12px] font-semibold text-muted underline-offset-2 active:underline disabled:opacity-50";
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

/** How long a special lasts: "3 days left", or "until Jan 14" when it runs past this week. */
export function Ends({ validTo, className = "" }: { validTo: string | null | undefined; className?: string }) {
  const text = specialEnds(validTo);
  if (!text) return null;
  const soon = text === "last day" || text === "1 day left" || text === "ended";
  return <span className={`${soon ? "font-semibold text-bad" : "text-muted"} ${className}`}>{text}</span>;
}
