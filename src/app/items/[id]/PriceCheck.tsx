"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, INPUT, UnitPrice, VerdictPill } from "@/components/ui";
import { type EntryForm, buildPriceInput, parseOptionalSize } from "@/core/price-entry";
import { type NormalizedPrice, type PackSize, type UnitPreference, normalize } from "@/core/prices";
import type { Kind, UnitCode } from "@/core/units";
import { type Baseline, type VerdictSettings, formatDelta, judge } from "@/core/verdict";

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
}) {
  const chipList = chips ?? CHIPS[kind];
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
      ? { j, title: undefined }
      : flyerComparable
        ? { j: flyer!, title: "Compared with the cheapest flyer price this week" }
        : j
          ? { j, title: undefined }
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
    <Card className="space-y-2.5 px-3 py-3">
      <div className="flex gap-2">
        {chip === "multi" && (
          <>
            <input
              className="h-12 w-14 shrink-0 rounded-xl border border-line bg-card px-2 text-center text-[20px] font-semibold outline-none focus:border-ink"
              inputMode="numeric"
              value={count}
              onChange={(e) => setCount(e.target.value)}
              aria-label="How many"
            />
            <span className="flex h-12 shrink-0 items-center text-[15px] font-semibold text-muted">for</span>
          </>
        )}
        <label className="relative block min-w-0 flex-1">
          <span aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[20px] font-semibold text-muted">
            $
          </span>
          <input
            className="h-12 w-full rounded-xl border border-line bg-card pr-3 pl-8 text-[20px] font-semibold outline-none placeholder:text-[16px] placeholder:font-normal placeholder:text-muted/70 focus:border-ink"
            inputMode="decimal"
            enterKeyHint="done"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={chip === "multi" ? "7.00" : "Shelf price"}
            aria-label="Price on the tag"
          />
        </label>
        {chip !== "multi" && (
          <span className="flex h-12 shrink-0 items-center rounded-xl bg-chip px-3 text-[15px] font-semibold" aria-hidden>
            {BADGE[chip]}
          </span>
        )}
      </div>
      <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]" role="group" aria-label="How the tag shows the price">
        {chipList.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={c === chip}
            onClick={() => setChip(c)}
            className={`h-8 shrink-0 rounded-full px-3 text-[13px] font-semibold whitespace-nowrap ${c === chip ? "bg-ink text-white" : "bg-chip text-ink"}`}
          >
            {LABEL[c]}
          </button>
        ))}
      </div>
      {chip === "total" && (
        <div className="flex gap-2">
          <input className={INPUT} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Weight on the label" aria-label="Weight on the label" />
          <select className={`${INPUT} w-20`} value={amountUnit} onChange={(e) => setAmountUnit(e.target.value as UnitCode)} aria-label="Unit">
            {SIZE_UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </div>
      )}
      {chip === "each" && kind !== "count" && (
        <div className="flex gap-2">
          <input className={INPUT} inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value)} placeholder="Size of one (optional)" aria-label="Size of one" />
          <select className={`${INPUT} w-20`} value={sizeUnit} onChange={(e) => setSizeUnit(e.target.value as UnitCode)} aria-label="Size unit">
            {SIZE_UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </div>
      )}

      {typedSize && !typedSize.ok && <p className="text-[12px] text-bad">{typedSize.error}</p>}
      {built && !built.ok && price.trim() && <p className="text-[12px] text-muted">{built.error}</p>}
      {preview && (
        <div className="flex items-center gap-3 rounded-xl bg-paper px-3 py-2.5" aria-live="polite">
          <div className="min-w-0 flex-1">
            <p className="text-[16px]">
              <UnitPrice price={preview} pref={unitPref} />
            </p>
            {j?.baseline && (
              <p className="text-[12px] text-muted">
                vs usual <UnitPrice price={j.baseline} pref={unitPref} /> at {j.baseline.storeName}
                {j.verdict === "unknown" && " · add the size of one to compare"}
              </p>
            )}
            {cheapest && flyerComparable && (
              <p className="text-[12px] text-muted">
                vs cheapest flyer: <UnitPrice price={cheapest.price} pref={unitPref} /> at {cheapest.storeName}
                {(pill?.j !== flyer || flyer!.delta! < -0.005) && (
                  <b className="ml-1 font-semibold text-ink">
                    · {pill?.j !== flyer && formatDelta(flyer!.delta!)}
                    {pill?.j !== flyer && flyer!.delta! < -0.005 && ", "}
                    {flyer!.delta! < -0.005 && "beats every flyer"}
                  </b>
                )}
              </p>
            )}
            {!j?.baseline && !flyerComparable && (
              <p className="text-[12px] text-muted">
                {cheapest ? "The flyers price it differently, so they can't be compared." : "Not in this week's flyers and not logged yet: nothing to compare with."}
              </p>
            )}
          </div>
          {pill && <VerdictPill verdict={pill.j.verdict} delta={pill.j.delta} title={pill.title} />}
        </div>
      )}
      {preview && (
        <Link href={`/log?${params.toString()}`} className="block text-center text-[13px] font-semibold text-muted underline underline-offset-2">
          We bought it: log this price
        </Link>
      )}
    </Card>
  );
}
