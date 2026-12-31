import Link from "next/link";
import BackLink from "./BackLink";
import { type NormalizedPrice, type UnitPreference, formatUnitPrice } from "@/core/prices";
import { formatDate, specialEnds } from "@/core/dates";
import { type HistoryNote, percentOff } from "@/core/flyer-history";
import { formatCents } from "@/core/prices";
import { monogram, monogramTone } from "@/core/store-icons";
import { type Verdict, formatDelta } from "@/core/verdict";

/**
 * The blue-grey top of every page. `children` go inside it (a search box, a total).
 * `open`: a sticky BrandBar follows right after, which closes the shape instead.
 */
export function PageHeader({
  eyebrow,
  title,
  right,
  back,
  icon,
  open = false,
  children,
}: {
  /** the line under the title */
  eyebrow?: React.ReactNode;
  title: string;
  right?: React.ReactNode;
  /** shows "‹ Back"; where it goes when the app was opened on this page */
  back?: string;
  /** left of the title, e.g. a store's logo */
  icon?: React.ReactNode;
  open?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <header className={`brand-band relative isolate pt-[max(env(safe-area-inset-top),14px)] ${open ? "" : "mb-5 pb-5 before:rounded-b-[26px]"}`}>
      {back && <BackLink fallback={back} />}
      <div className={`flex items-center justify-between gap-3 ${back ? "" : "pt-2"}`}>
        {icon}
        <div className="min-w-0 flex-1">
          <h1 className="display line-clamp-2 text-[28px] leading-[1.08] text-balance [overflow-wrap:anywhere]">{title}</h1>
          {eyebrow && <p className="mt-1 text-[14px] font-medium text-brand-soft">{eyebrow}</p>}
        </div>
        {right}
      </div>
      {children}
    </header>
  );
}

/** The search or add bar under an `open` header: stays at the top while the page scrolls. */
export const BRAND_BAR = "brand-band sticky top-0 z-30 mb-5 pt-3 pb-4 before:rounded-b-[26px] before:shadow-lift";
/** The text box and button that sit in it. */
export const BAR_INPUT =
  "h-[3.25rem] min-w-0 flex-1 rounded-2xl bg-card px-4 text-[17px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-muted focus:ring-4 focus:ring-tag/60";
export const BAR_BUTTON =
  "h-[3.25rem] shrink-0 rounded-2xl bg-tag px-5 text-[16px] font-bold text-ink transition-transform active:scale-95 disabled:opacity-60";

const HEADING = "text-[18px] font-bold text-ink";

/** "Meat · 4": the part after the last dot is a quiet count. */
export function Heading({ children }: { children: string }) {
  const m = children.match(/^(.*) · (\d+)$/);
  return (
    <h2 className={HEADING}>
      {m ? (
        <>
          {m[1]} <span className="font-medium text-muted">· {m[2]}</span>
        </>
      ) : (
        children
      )}
    </h2>
  );
}

export function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="mb-7">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <Heading>{title}</Heading>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`overflow-hidden rounded-[20px] border border-line bg-card shadow-card ${className}`}>{children}</div>;
}

/** A card row; rows inside a Card get dividers. */
export function Row({ children, href, className = "" }: { children: React.ReactNode; href?: string; className?: string }) {
  const cls = `flex min-h-14 items-center gap-3 px-4 py-3 border-line [&:not(:first-child)]:border-t ${className}`;
  return href ? (
    <Link href={href} className={`${cls} transition-colors active:bg-chip`}>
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

/** Only a good deal gets solid colour, so it's what the eye lands on. */
const VERDICT_STYLE: Record<Verdict, string> = {
  good: "bg-good text-white",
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
    <span title={titleOverride ?? title} className={`narrow inline-block shrink-0 rounded-lg px-2 py-0.5 text-[14px] leading-[1.35] font-extrabold whitespace-nowrap ${VERDICT_STYLE[verdict]}`}>
      {label}
    </span>
  );
}

/**
 * A price the way store signs set it: big dollars, raised cents, small unit.
 * Plain inline text, so it still reads (and copies) as "$13.21/kg".
 */
export function SignPrice({ text, className = "" }: { text: string; className?: string }) {
  const m = text.match(/^(\$)([\d,]+)(\.\d+)?(.*)$/);
  if (!m) return <span className={`price ${className}`}>{text}</span>;
  return (
    <span className={`price whitespace-nowrap ${className}`}>
      <span className="align-[0.38em] text-[0.6em]">{m[1]}</span>
      {m[2]}
      {m[3] && <span className="align-[0.38em] text-[0.6em]">{m[3]}</span>}
      {m[4] && <span className="text-[0.6em] font-bold tracking-normal">{m[4]}</span>}
    </span>
  );
}

/** The yellow shelf tag: the price to look at. */
export function PriceTag({ price, pref, size = "md" }: { price: NormalizedPrice; pref: UnitPreference; size?: "md" | "lg" | "xl" }) {
  const f = formatUnitPrice(price, pref);
  const s = { md: "gap-1.5 rounded-lg px-2 pt-0.5 text-[22px]", lg: "gap-2 rounded-xl px-2.5 pt-1 text-[32px]", xl: "gap-2.5 rounded-2xl px-3.5 pt-1.5 pb-0.5 text-[46px]" }[size];
  return (
    <span className={`tag-hole inline-flex max-w-full items-center bg-tag leading-[1.15] text-ink ${s}`}>
      <SignPrice text={f.primary} />
    </span>
  );
}

/** "$9.90/kg ($4.49/lb)": metric first unless the household flips it. */
export function UnitPrice({ price, pref }: { price: NormalizedPrice; pref: UnitPreference }) {
  const f = formatUnitPrice(price, pref);
  return (
    <span className="whitespace-nowrap">
      <span className="narrow font-bold">{f.primary}</span>
      {f.secondary && <span className="narrow ml-1 text-muted">({f.secondary})</span>}
    </span>
  );
}

/** The other unit, for next to a PriceTag: "$4.49/lb". */
export function OtherUnit({ price, pref, className = "" }: { price: NormalizedPrice; pref: UnitPreference; className?: string }) {
  const f = formatUnitPrice(price, pref);
  return f.secondary ? <span className={`narrow font-semibold whitespace-nowrap text-muted ${className}`}>({f.secondary})</span> : null;
}

/** What the flyer prints, unless that's just the per-kg or per-lb price already on screen. */
export function printedPrice(priceText: string, price: NormalizedPrice): string | null {
  const f = formatUnitPrice(price);
  const known = [f.primary, f.secondary, f.primary.replace(" ea", ""), `${f.secondary} (${f.primary})`, `${f.primary} (${f.secondary})`];
  return known.includes(priceText) ? null : priceText;
}

export function AwayTag() {
  return (
    <span title="Out-of-town store: kept as a record, never used as your usual price" className="ml-1.5 whitespace-nowrap rounded-md bg-chip px-1.5 py-0.5 text-[12px] font-semibold text-muted">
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
      <span title="No flyer had it cheaper in the weeks the app has seen" className="narrow inline-block rounded-md border-[1.5px] border-ink px-1.5 py-px text-[12px] font-bold whitespace-nowrap text-ink">
        Lowest in {note.weeks} wks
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
  return <span className="ml-1.5 rounded-md bg-tag px-1.5 py-0.5 text-[12px] font-bold text-ink">Sale</span>;
}

const ICON_SIZE = {
  xs: "h-[18px] w-[18px] rounded-[5px] text-[8px]",
  sm: "h-[22px] w-[22px] rounded-md text-[9px]",
  md: "h-10 w-10 rounded-xl text-[13px]",
  lg: "h-[52px] w-[52px] rounded-[14px] text-[17px]",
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
  "inline-flex h-12 items-center justify-center gap-1.5 rounded-2xl bg-brand px-4 text-[15px] font-bold text-white shadow-card transition-transform active:scale-[0.98] disabled:opacity-50";
/** The yellow one: the main thing to do on the page. */
export const BTN_TAG =
  "inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-tag px-4 text-[17px] font-bold text-ink shadow-card transition-transform active:scale-[0.98] disabled:opacity-50";
export const BTN_SECONDARY =
  "inline-flex h-12 items-center justify-center gap-1.5 rounded-2xl border-[1.5px] border-brand/25 bg-card px-4 text-[15px] font-bold text-brand transition-transform active:scale-[0.98] active:bg-chip disabled:opacity-50";
export const BTN_SMALL =
  "inline-flex h-9 items-center justify-center rounded-xl bg-chip px-3 text-[13px] font-bold text-brand transition-transform active:scale-95 disabled:opacity-50";
/** A small text button with a finger-sized tap area that doesn't push the layout around. */
export const LINK_BUTTON =
  "-my-3 -mr-2 inline-flex h-11 items-center px-2 text-[14px] font-semibold text-brand underline decoration-brand/30 underline-offset-4 disabled:opacity-50";
export const INPUT =
  "h-12 w-full rounded-xl border-[1.5px] border-edge bg-card px-3.5 text-[16px] text-ink outline-none placeholder:text-muted/80 focus:border-brand focus:ring-4 focus:ring-brand/10";
export const LABEL = "mb-1.5 block text-[14px] font-bold text-ink";
/** Pick one of several (stores, how the tag reads). */
export const PILL = "inline-flex items-center justify-center rounded-full border-[1.5px] font-semibold whitespace-nowrap transition-colors";
export const PILL_ON = "border-brand bg-brand text-white";
export const PILL_OFF = "border-line bg-card text-ink active:bg-chip";

export function Note({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "bad" | "good" }) {
  const cls = { muted: "bg-chip text-ink", bad: "bg-bad-bg text-bad", good: "bg-good-bg text-good" }[tone];
  return <p className={`rounded-2xl px-4 py-3 text-[14px] leading-snug ${cls}`}>{children}</p>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-[20px] border-2 border-dashed border-line px-5 py-8 text-center text-[15px] leading-snug text-balance text-muted">{children}</p>;
}

/** How long a special lasts: "3 days left", or "until Jan 14" when it runs past this week. */
export function Ends({ validTo, className = "" }: { validTo: string | null | undefined; className?: string }) {
  const text = specialEnds(validTo);
  if (!text) return null;
  const soon = text === "last day" || text === "1 day left" || text === "ended";
  return <span className={`whitespace-nowrap ${soon ? "font-bold text-bad" : "text-muted"} ${className}`}>{text}</span>;
}
