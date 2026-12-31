/**
 * Charts drawn as plain SVG and HTML on the server: no chart library, nothing
 * fetched, and they show offline like the rest of the page.
 */
import { formatDate } from "@/core/dates";
import { type UnitPreference, formatCents } from "@/core/prices";
import { GRAMS_PER_LB, type Kind } from "@/core/units";
import type { ItemInsights } from "@/server/insights";

/** Colours for stores in a chart: never green or red (good and bad) or amber (the flyer line). */
const STORE_COLOURS = ["#25445c", "#7c3aed", "#0e7490", "#be185d", "#64748b", "#1d4ed8"];
const FLYER = "#b45309";

/** Cents per kg / L / item as shown: per lb with the imperial preference. */
export function shown(cents: number, kind: Kind, pref: UnitPreference): number {
  return kind === "mass" && pref === "imperial" ? (cents * GRAMS_PER_LB) / 1000 : cents;
}
export function unitLabel(kind: Kind, pref: UnitPreference): string {
  return kind === "mass" ? (pref === "imperial" ? "/lb" : "/kg") : kind === "volume" ? "/L" : " ea";
}
const dollars = (cents: number) => (cents >= 10_000 ? `$${Math.round(cents / 100)}` : `$${(cents / 100).toFixed(cents >= 1000 ? 0 : 2)}`);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const t = (d: string) => Date.parse(`${d}T12:00:00Z`);

function niceTicks(lo: number, hi: number, count = 4): number[] {
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

/** The item page graph: what was paid (by store), the best flyer price each week, and the usual-price band. */
export function PriceChart({ ins, pref, sameBand }: { ins: ItemInsights; pref: UnitPreference; sameBand: number }) {
  const { kind, paid, flyer, usual, today } = ins;
  const W = 340;
  const H = 200;
  const L = 46;
  const R = 10;
  const T = 12;
  const B = 26;
  const v = (c: number) => shown(c, kind, pref);

  const dates = [...paid.map((p) => p.date), ...flyer.map((f) => f.date)];
  const end = t(today);
  let start = Math.min(...dates.map(t), end);
  if (end - start < 42 * 86_400_000) start = end - 42 * 86_400_000;
  const values = [...paid.map((p) => v(p.unitCents)), ...flyer.map((f) => v(f.unitCents))];
  if (usual !== null) values.push(v(usual) * (1 - sameBand), v(usual) * (1 + sameBand));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max((max - min) * 0.12, max * 0.04, 10);
  const lo = Math.max(0, min - pad);
  const hi = max + pad;
  const x = (d: string) => L + ((t(d) - start) / (end - start || 1)) * (W - L - R);
  const y = (val: number) => T + (1 - (val - lo) / (hi - lo)) * (H - T - B);

  const stores = [...new Set(paid.map((p) => p.storeName))];
  const colour = new Map(stores.map((s, i) => [s, STORE_COLOURS[i % STORE_COLOURS.length]!]));

  // a label at the start of each month, thinned so they don't touch
  const months: { at: number; label: string }[] = [];
  const d0 = new Date(start);
  for (let m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1)); m.getTime() <= end; m.setUTCMonth(m.getUTCMonth() + 1)) {
    months.push({ at: L + ((m.getTime() - start) / (end - start)) * (W - L - R), label: MONTHS[m.getUTCMonth()]! });
  }
  const every = Math.ceil(months.length / 6);
  const flyerPath = flyer.map((f, i) => `${i ? "L" : "M"}${x(f.date).toFixed(1)} ${y(v(f.unitCents)).toFixed(1)}`).join(" ");

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Price history: ${paid.length} prices paid, ${flyer.length} weeks of flyer prices`}>
        {usual !== null && (
          <g>
            <rect x={L} width={W - L - R} y={y(v(usual) * (1 + sameBand))} height={Math.max(2, y(v(usual) * (1 - sameBand)) - y(v(usual) * (1 + sameBand)))} fill="var(--color-brand)" opacity="0.1" />
            <line x1={L} x2={W - R} y1={y(v(usual))} y2={y(v(usual))} stroke="var(--color-brand)" strokeWidth="1.2" strokeDasharray="4 3" opacity="0.7" />
            <text x={W - R - 2} y={y(v(usual) * (1 + sameBand)) - 3} textAnchor="end" fontSize="11" fontWeight="700" fill="var(--color-brand)">
              usual
            </text>
          </g>
        )}
        {niceTicks(lo, hi).map((tick) => (
          <g key={tick}>
            <line x1={L} x2={W - R} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" strokeWidth="1" />
            <text x={L - 6} y={y(tick) + 4} textAnchor="end" fontSize="11.5" fill="var(--color-muted)" className="narrow">
              {dollars(tick)}
            </text>
          </g>
        ))}
        {months.map(
          (m, i) =>
            i % every === 0 && (
              <text key={i} x={m.at} y={H - 8} textAnchor="middle" fontSize="11.5" fill="var(--color-muted)">
                {m.label}
              </text>
            ),
        )}
        {flyer.length > 1 && <path d={flyerPath} fill="none" stroke={FLYER} strokeWidth="2" strokeDasharray="5 3" strokeLinejoin="round" />}
        {flyer.map((f) => (
          <rect key={f.date} x={x(f.date) - 3} y={y(v(f.unitCents)) - 3} width="6" height="6" fill={FLYER} transform={`rotate(45 ${x(f.date)} ${y(v(f.unitCents))})`}>
            <title>{`${f.storeName} flyer, week of ${formatDate(f.date)}: ${formatCents(v(f.unitCents))}${unitLabel(kind, pref)}`}</title>
          </rect>
        ))}
        {paid.map((p, i) => (
          <circle
            key={i}
            cx={x(p.date)}
            cy={y(v(p.unitCents))}
            r="5.5"
            fill={p.isSale ? "white" : colour.get(p.storeName)}
            stroke={p.isSale ? colour.get(p.storeName) : "white"}
            strokeWidth={p.isSale ? 2.6 : 1.5}
          >
            <title>{`${p.storeName}, ${formatDate(p.date)}: ${formatCents(v(p.unitCents))}${unitLabel(kind, pref)}${p.isSale ? " (sale)" : ""}`}</title>
          </circle>
        ))}
        <text x={L - 6} y={T - 1} textAnchor="end" fontSize="10.5" fill="var(--color-muted)">
          {unitLabel(kind, pref).trim()}
        </text>
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[13.5px] text-muted">
        {stores.map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full" style={{ background: colour.get(s) }} />
            <span className="font-semibold text-ink">{s}</span>
          </span>
        ))}
        {paid.some((p) => p.isSale) && (
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full border-[2.5px] border-muted" />
            on sale
          </span>
        )}
        {flyer.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rotate-45" style={{ background: FLYER }} />
            best flyer price each week
          </span>
        )}
        {usual !== null && (
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-4 rounded-sm bg-brand/15" />
            usual ±{Math.round(sameBand * 100)}%
          </span>
        )}
      </figcaption>
    </figure>
  );
}

/** Spending per month: one bar each, this month highlighted. */
export function MonthBars({ months }: { months: { month: string; cents: number }[] }) {
  const max = Math.max(...months.map((m) => m.cents), 1);
  return (
    <div className="flex h-44 items-end gap-1" role="img" aria-label="Spending per month">
      {months.map((m, i) => {
        const last = i === months.length - 1;
        return (
          <div key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            {m.cents > 0 && (last || m.cents === max) && <span className="narrow text-[12px] font-bold whitespace-nowrap">{dollars(m.cents)}</span>}
            <div
              className={`w-full rounded-t-md ${last ? "bg-tag ring-1 ring-ink/20" : "bg-brand/75"}`}
              style={{ height: `${Math.max((m.cents / max) * 100, m.cents ? 3 : 0)}%` }}
              title={`${MONTHS[Number(m.month.slice(5)) - 1]} ${m.month.slice(0, 4)}: ${formatCents(m.cents)}`}
            />
            <span className={`text-[12px] ${last ? "font-bold text-ink" : "text-muted"}`}>{MONTHS[Number(m.month.slice(5)) - 1]!.charAt(0)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Horizontal bars: label, bar, amount. `icon` goes before the label (a store logo). */
export function Bars({ rows }: { rows: { key: string; label: React.ReactNode; cents: number; icon?: React.ReactNode; href?: string }[] }) {
  const max = Math.max(...rows.map((r) => r.cents), 1);
  const total = rows.reduce((s, r) => s + r.cents, 0);
  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const inner = (
          <>
            <div className="flex items-center gap-2 text-[15px]">
              {r.icon}
              <span className="min-w-0 flex-1 truncate font-semibold">{r.label}</span>
              <span className="price shrink-0 text-[17px]">{formatCents(r.cents)}</span>
              <span className="narrow w-10 shrink-0 text-right text-[13px] text-muted">{Math.round((r.cents / total) * 100)}%</span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-chip">
              <div className="h-full rounded-full bg-brand/80" style={{ width: `${(r.cents / max) * 100}%` }} />
            </div>
          </>
        );
        return r.href ? (
          <a key={r.key} href={r.href} className="block active:opacity-70">
            {inner}
          </a>
        ) : (
          <div key={r.key}>{inner}</div>
        );
      })}
    </div>
  );
}
