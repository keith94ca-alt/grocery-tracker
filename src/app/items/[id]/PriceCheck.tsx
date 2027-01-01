"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Card, INPUT, PILL, PILL_OFF, PILL_ON, SignPrice, UnitPrice } from "@/components/ui";
import { type EntryForm, buildPriceInput, parseOptionalSize } from "@/core/price-entry";
import { type NormalizedPrice, type PackSize, type UnitPreference, formatUnitPrice, normalize } from "@/core/prices";
import type { Kind, UnitCode } from "@/core/units";
import { type Baseline, type Verdict, type VerdictSettings, formatDelta, judge } from "@/core/verdict";

export type Chip = "kg" | "lb" | "100g" | "L" | "100mL" | "each" | "multi" | "total";

const LABEL: Record<Chip, string> = {
  kg: "/kg",
  lb: "/lb",
  "100g": "/100 g",
  L: "/L",
  "100mL": "/100 mL",
  each: "each",
  multi: "2 for…",
  total: "total + weight",
};
/** what the price field is "per", next to it */
const BADGE: Record<Chip, string> = { ...LABEL, total: "total" };
const CHIPS: Record<Kind, Chip[]> = {
  mass: ["lb", "kg", "100g", "each", "total"],
  volume: ["each", "L", "100mL", "total"],
  count: ["each", "multi"],
};
/** For something we've never bought, offer every way a tag can read. */
export const ALL_CHIPS: Record<Kind, Chip[]> = {
  mass: ["lb", "kg", "100g", "each", "total"],
  volume: ["each", "L", "100mL", "total", "multi"],
  count: ["each", "multi", "lb", "kg", "total"],
};

export interface FlyerCheapest {
  storeName: string;
  /** per kg / L / item */
  price: NormalizedPrice;
}
const SIZE_UNITS: UnitCode[] = ["g", "kg", "lb", "oz", "mL", "L"];

function toForm(chip: Chip, price: string, amount: string, amountUnit: UnitCode, count: string): EntryForm {
  switch (chip) {
    case "each":
      return { mode: "each", price };
    case "multi":
      return { mode: "multi", price, count };
    case "total":
      return { mode: "total", price, amount, amountUnit };
    default:
      return { mode: "per", price, perUnit: chip };
  }
}

/** The answer in words, big enough to read at arm's length. */
const ANSWER: Record<Verdict, { usual: string; flyers: string; look: string }> = {
  good: { usual: "Good price", flyers: "Beats the flyers", look: "bg-good text-white" },
  same: { usual: "About the usual", flyers: "Same as the flyers", look: "bg-mid-bg text-mid" },
  skip: { usual: "More than usual", flyers: "Cheaper in a flyer", look: "bg-bad text-white" },
  unknown: { usual: "Can't compare yet", flyers: "Can't compare yet", look: "bg-chip text-ink" },
  new: { usual: "Nothing to compare", flyers: "Nothing to compare", look: "bg-chip text-ink" },
};

/**
 * "Is the price on this shelf tag any good?" without saving anything: type it
 * the way the tag shows it and see it in both units against what we usually
 * pay and against the cheapest flyer price this week. Works for things we've
 * never bought too (then only the flyers are there to compare with).
 */
export default function PriceCheck({
  productId,
  name,
  kind,
  chips,
  baseline,
  cheapest,
  packSize,
  unitPref,
  verdictSettings,
  focus = false,
}: {
  productId: number | null;
  /** what to call it when logging (new items are created) */
  name: string;
  kind: Kind;
  chips?: Chip[];
  baseline: Baseline | null;
  cheapest: FlyerCheapest | null;
  packSize: PackSize | null;
  unitPref: UnitPreference;
  verdictSettings: VerdictSettings;
  /** opened from a scan: bring the price box up, ready to type */
  focus?: boolean;
}) {
  const chipList = chips ?? CHIPS[kind];
  const priceBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focus) return;
    const el = priceBox.current;
    if (!el) return;
    el.closest("section")?.scrollIntoView({ block: "start" });
    // preventScroll: the section is already in view; a focus scroll would hide its heading under the keyboard
    el.focus({ preventScroll: true });
  }, [focus]);
  const [chip, setChip] = useState<Chip>(chipList[0]!);
  const [price, setPrice] = useState("");
  const [amount, setAmount] = useState("");
  const [amountUnit, setAmountUnit] = useState<UnitCode>(kind === "volume" ? "L" : "kg");
  const [count, setCount] = useState("2");
  const [size, setSize] = useState("");
  const [sizeUnit, setSizeUnit] = useState<UnitCode>(kind === "volume" ? "mL" : "g");

  const form = toForm(chip, price, amount, amountUnit, count);
  const built = price.trim() ? buildPriceInput(form) : null;
  const preview = built?.ok ? normalize(built.input) : null;
  const typedSize = chip === "each" && kind !== "count" ? parseOptionalSize(size, sizeUnit) : null;
  const pack = (typedSize?.ok && typedSize.size) || packSize;
  const j = preview && baseline ? judge(preview, baseline, verdictSettings, pack) : null;
  const flyer =
    preview && cheapest
      ? judge(preview, { ...cheapest.price, storeName: cheapest.storeName, paidOn: "", stale: false }, verdictSettings, pack)
      : null;
  const flyerComparable = flyer && flyer.delta !== null;
  // The pill: against what we usually pay if we have that, else against the flyers.
  const pill =
    j && j.delta !== null
      ? { j, against: "usual" as const }
      : flyerComparable
        ? { j: flyer!, against: "flyers" as const }
        : j
          ? { j, against: "usual" as const }
          : null;

  const params = new URLSearchParams({ mode: form.mode, price: price.trim() });
  if (productId) params.set("product", String(productId));
  else params.set("name", name);
  if (form.perUnit) params.set("per", form.perUnit);
  if (form.mode === "total" && amount) params.set("amount", amount.trim());
  if (form.mode === "total") params.set("unit", amountUnit);
  if (form.mode === "multi") params.set("count", count);
  if (typedSize?.ok && typedSize.size) {
    params.set("size", size.trim());
    params.set("sizeUnit", sizeUnit);
  }

  return (
    <Card className="space-y-3 p-3.5">
      <div className="flex gap-2">
        {chip === "multi" && (
          <>
            <input
              className="h-16 w-16 shrink-0 rounded-2xl border-2 border-edge bg-card px-2 text-center text-[28px] font-extrabold outline-none focus:border-brand"
              inputMode="numeric"
              value={count}
              onChange={(e) => setCount(e.target.value)}
              aria-label="How many"
            />
            <span className="flex h-16 shrink-0 items-center text-[17px] font-semibold text-muted">for</span>
          </>
        )}
        <label className="relative block min-w-0 flex-1">
          <span aria-hidden className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[24px] font-bold text-muted">
            $
          </span>
          <input
            className="price h-16 w-full rounded-2xl border-2 border-edge bg-card pr-3 pl-9 text-[32px] outline-none placeholder:text-[19px] placeholder:font-medium placeholder:tracking-normal placeholder:text-muted focus:border-brand focus:ring-4 focus:ring-brand/10"
            ref={priceBox}
            inputMode="decimal"
            enterKeyHint="done"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={chip === "multi" ? "7.00" : "Shelf price"}
            aria-label="Price on the tag"
          />
        </label>
        {chip !== "multi" && (
          <span className="flex h-16 shrink-0 items-center px-1 text-[19px] font-bold" aria-hidden>
            {BADGE[chip]}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="How the tag shows the price">
        {chipList.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={c === chip}
            onClick={() => setChip(c)}
            className={`${PILL} h-10 px-3.5 text-[15px] ${c === chip ? PILL_ON : PILL_OFF}`}
          >
            {LABEL[c]}
          </button>
        ))}
      </div>
      {chip === "total" && (
        <div className="flex gap-2">
          <input className={INPUT} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Weight on the label" aria-label="Weight on the label" />
          <select className={`${INPUT} w-24! shrink-0`} value={amountUnit} onChange={(e) => setAmountUnit(e.target.value as UnitCode)} aria-label="Unit">
            {SIZE_UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </div>
      )}
      {chip === "each" && kind !== "count" && (
        <div className="flex gap-2">
          <input className={INPUT} inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value)} placeholder="Size of one (optional)" aria-label="Size of one" />
          <select className={`${INPUT} w-24! shrink-0`} value={sizeUnit} onChange={(e) => setSizeUnit(e.target.value as UnitCode)} aria-label="Size unit">
            {SIZE_UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </div>
      )}

      {typedSize && !typedSize.ok && <p className="text-[14px] text-bad">{typedSize.error}</p>}
      {built && !built.ok && price.trim() && <p className="text-[14px] text-muted">{built.error}</p>}
      {preview && (
        <div className="overflow-hidden rounded-2xl border border-line" aria-live="polite">
          {pill && (
            <p data-verdict={pill.j.verdict} className={`flex items-center justify-between gap-3 px-4 py-3 ${ANSWER[pill.j.verdict].look}`}>
              <span className="display text-[22px] leading-tight">{ANSWER[pill.j.verdict][pill.against]}</span>
              {pill.j.delta !== null && <span className="price shrink-0 text-[34px] leading-none">{formatDelta(pill.j.delta)}</span>}
            </p>
          )}
          <div className="space-y-1 px-4 py-3 text-[14px] leading-snug text-muted">
            <p className="text-ink">
              <SignPrice text={formatUnitPrice(preview, unitPref).primary} className="text-[30px] leading-none" />
              {formatUnitPrice(preview, unitPref).secondary && <span className="narrow ml-2 text-[16px] font-semibold text-muted">({formatUnitPrice(preview, unitPref).secondary})</span>}
            </p>
            {j?.baseline && (
              <p>
                vs usual <UnitPrice price={j.baseline} pref={unitPref} /> at {j.baseline.storeName}
                {j.verdict === "unknown" && " · add the size of one to compare"}
              </p>
            )}
            {cheapest && flyerComparable && (
              <p>
                vs cheapest flyer: <UnitPrice price={cheapest.price} pref={unitPref} /> at {cheapest.storeName}
                {(pill?.j !== flyer || flyer!.delta! < -0.005) && (
                  <b className="ml-1 font-bold text-ink">
                    · {pill?.j !== flyer && formatDelta(flyer!.delta!)}
                    {pill?.j !== flyer && flyer!.delta! < -0.005 && ", "}
                    {flyer!.delta! < -0.005 && "beats every flyer"}
                  </b>
                )}
              </p>
            )}
            {!j?.baseline && !flyerComparable && (
              <p>{cheapest ? "The flyers price it differently, so they can't be compared." : "Not in this week's flyers and not logged yet: nothing to compare with."}</p>
            )}
          </div>
        </div>
      )}
      {preview && (
        <Link href={`/log?${params.toString()}`} className="flex min-h-11 items-center justify-center text-[15px] font-bold text-brand underline decoration-brand/30 underline-offset-4">
          We bought it: log this price
        </Link>
      )}
    </Card>
  );
}
