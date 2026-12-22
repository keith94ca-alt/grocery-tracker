"use client";

import { useState } from "react";
import type { UnitPreference } from "@/core/prices";
import { parseAmount } from "@/core/price-entry";
import { type Amount, formatAmount, isAmount, stepAmount } from "@/core/quantity";
import { type Kind, kindOf } from "@/core/units";
import type { ListRowView } from "@/server/list";

/** What's planned: set by someone, or suggested from last time, or one package. Null: needs a weight. */
export function plannedAmount(row: Pick<ListRowView, "amount" | "suggested" | "kind">): Amount | null {
  return row.amount ?? row.suggested ?? (row.kind === "mass" ? null : { quantity: 1, unit: "each" });
}

/** − 2 + on a list row. Tap the number to type an exact amount. */
export default function AmountStepper({ row, pref, onChange }: { row: ListRowView; pref: UnitPreference; onChange: (a: Amount) => void }) {
  const [typing, setTyping] = useState<string | null>(null);
  const kind: Kind = row.kind ?? "count";
  const amount = plannedAmount(row);
  const unit = amount?.unit ?? (pref === "imperial" ? "lb" : "kg");
  const weight = kindOf(unit) !== "count";
  const step = (d: 1 | -1) => onChange(stepAmount(amount, d, kind, pref === "imperial"));
  const atMin = !amount || formatAmount(stepAmount(amount, -1, kind, pref === "imperial")) === formatAmount(amount);

  function finish() {
    const quantity = parseAmount(typing ?? "", unit);
    const next = { quantity, unit };
    if (isAmount(next)) onChange(next);
    setTyping(null);
  }

  if (typing !== null) {
    return (
      <form
        className="flex h-9 shrink-0 items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          finish();
        }}
      >
        <input
          autoFocus
          value={typing}
          onChange={(e) => setTyping(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={finish}
          inputMode={weight ? "decimal" : "numeric"}
          enterKeyHint="done"
          aria-label={`How much ${row.name}${weight ? ` in ${unit}` : ""}`}
          className="h-9 w-16 rounded-lg border border-ink bg-card px-2 text-center text-[16px] font-semibold outline-none"
        />
        {weight && <span className="text-[13px] text-muted">{unit}</span>}
      </form>
    );
  }
  const button = "flex h-11 w-8 items-center justify-center text-[18px] leading-none text-ink active:opacity-50 disabled:opacity-25";
  return (
    <div role="group" aria-label={`How much ${row.name}`} className="-my-1 flex shrink-0 items-center">
      <button type="button" className={button} disabled={atMin} onClick={() => step(-1)} aria-label={`Less ${row.name}`}>
        −
      </button>
      <button
        type="button"
        onClick={() => setTyping(amount ? String(Number(amount.quantity.toFixed(3))) : "")}
        aria-label={amount ? `${formatAmount(amount)}${!row.amount && row.suggested ? ", same as last time" : ""}. Change` : `Set a weight for ${row.name}`}
        className={`h-9 min-w-9 rounded-lg px-1.5 text-center text-[13px] font-semibold whitespace-nowrap ${amount ? "bg-chip" : "border border-dashed border-muted text-muted"} ${row.amount ? "" : "text-muted"}`}
      >
        {amount ? formatAmount(amount) : `? ${unit}`}
      </button>
      <button type="button" className={button} onClick={() => step(1)} aria-label={`More ${row.name}`}>
        +
      </button>
    </div>
  );
}
