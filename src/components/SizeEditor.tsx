"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setFlyerSizeAction } from "@/app/actions";
import { parseOptionalSize } from "@/core/price-entry";
import type { PackSize } from "@/core/prices";
import type { UnitCode } from "@/core/units";
import { BTN, BTN_SMALL, INPUT, LINK_BUTTON } from "./ui";

const SIZE_UNITS: UnitCode[] = ["kg", "g", "lb", "oz", "L", "mL"];
const show = (s: PackSize) => `${s.quantity} ${s.unit}`;

/**
 * "The flyer doesn't say how big it is, but the pack does": the size the
 * household reads off the package, remembered for this flyer item at this
 * store (next week's flyer too), so it can be compared per kg or L.
 */
export default function SizeEditor({
  flyerKey,
  storeName,
  current,
  defaultUnit = "kg",
}: {
  flyerKey: string;
  storeName: string;
  current: PackSize | null;
  defaultUnit?: UnitCode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(current ? String(current.quantity) : "");
  const [unit, setUnit] = useState<UnitCode>(current?.unit ?? defaultUnit);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (size: PackSize | null) =>
    start(async () => {
      const r = await setFlyerSizeAction(flyerKey, storeName, size).catch(() => null);
      if (!r) return setError("No signal: not saved. Try again in a moment.");
      if (!r.ok) return setError(r.error);
      setError(null);
      setOpen(false);
      router.refresh();
    });

  if (!open) {
    return current ? (
      <span className="inline-flex items-center gap-1.5 text-[13.5px] text-muted">
        <span>
          Your size: <b className="font-semibold text-ink">{show(current)}</b>
        </span>
        <button type="button" onClick={() => setOpen(true)} className={LINK_BUTTON} aria-label={`Change the size of ${storeName} ${flyerKey}`}>
          Change
        </button>
      </span>
    ) : (
      <button type="button" onClick={() => setOpen(true)} className={BTN_SMALL}>
        + Enter the size
      </button>
    );
  }

  return (
    <form
      className="mt-1 w-full"
      onSubmit={(e) => {
        e.preventDefault();
        const size = parseOptionalSize(amount, unit);
        if (!size.ok) return setError(size.error);
        if (!size.size) return setError("Enter the weight or volume on the pack");
        save(size.size);
      }}
    >
      <p className="mb-1.5 text-[13.5px] leading-snug text-muted">The weight or volume printed on the pack:</p>
      <div className="flex gap-2">
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          enterKeyHint="done"
          autoFocus
          placeholder="e.g. 2.56"
          aria-label="Size on the pack"
          className={`${INPUT} h-11! min-w-0 flex-1`}
        />
        <select value={unit} onChange={(e) => setUnit(e.target.value as UnitCode)} aria-label="Size unit" className={`${INPUT} h-11! w-20! shrink-0 px-2!`}>
          {SIZE_UNITS.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
        <button className={`${BTN} h-11 shrink-0`} disabled={pending}>
          {pending ? "…" : "Save"}
        </button>
      </div>
      <div className="mt-1 flex gap-4">
        <button type="button" onClick={() => (setOpen(false), setError(null))} className={LINK_BUTTON}>
          Cancel
        </button>
        {current && (
          <button type="button" onClick={() => save(null)} disabled={pending} className={LINK_BUTTON}>
            Remove my size
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-[14px] font-semibold text-bad">{error}</p>}
    </form>
  );
}
