"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deletePriceAction, savePriceAction, skipListItemAction } from "@/app/actions";
import { BTN, BTN_SECONDARY, INPUT, LABEL, Note, StoreIcon, VerdictPill } from "@/components/ui";
import { localDate } from "@/core/dates";
import { AMOUNT_UNITS, PER_UNITS, buildPriceInput, parseAmount, type EntryForm, type EntryMode, type PerUnit } from "@/core/price-entry";
import { formatUnitPriceInline, normalize, type UnitPreference } from "@/core/prices";
import type { UnitCode } from "@/core/units";
import { judge, type VerdictSettings } from "@/core/verdict";
import type { LogInitial, LogProduct, ReceiptState } from "@/server/log";

const MODES: { value: EntryMode; label: string; hint: string }[] = [
  { value: "total", label: "Total", hint: "Price on the label + the weight (Costco, meat counter)" },
  { value: "per", label: "Per kg / lb", hint: "Shelf price per kg, lb or 100 g" },
  { value: "each", label: "Each", hint: "Price for one item or package" },
  { value: "multi", label: "Multi-buy", hint: "e.g. 2 for $7" },
];
const PACK_UNITS: UnitCode[] = ["g", "kg", "lb", "oz", "mL", "L"];

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 rounded-xl bg-chip p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`h-9 min-w-0 flex-1 rounded-lg px-1 text-[13px] font-semibold ${o.value === value ? "bg-card text-ink shadow-sm" : "text-muted"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function LogForm({
  products,
  stores,
  initial,
  receipt,
  unitPref,
  verdictSettings,
}: {
  products: LogProduct[];
  stores: { name: string; local: boolean; logo: string | null }[];
  initial: LogInitial;
  receipt: ReceiptState | null;
  unitPref: UnitPreference;
  verdictSettings: VerdictSettings;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [productName, setProductName] = useState(initial.productName);
  const [storeName, setStoreName] = useState(initial.storeName);
  const [form, setForm] = useState<EntryForm>(initial.form);
  const [isSale, setIsSale] = useState(initial.isSale);
  const [paidOn, setPaidOn] = useState(initial.paidOn);
  const [note, setNote] = useState(initial.note);
  const [packAmount, setPackAmount] = useState("");
  const [packUnit, setPackUnit] = useState<UnitCode>("g");
  const [rememberSize, setRememberSize] = useState(false);

  const product = products.find((p) => p.name.toLowerCase() === productName.trim().toLowerCase());
  const store = stores.find((s) => s.name.toLowerCase() === storeName.trim().toLowerCase());
  const storePack = product?.packs[storeName.trim().toLowerCase()];

  // Prefill a remembered size when the item or store changes (only into empty fields).
  const prefill = (pName: string, sName: string) => {
    const p = products.find((x) => x.name.toLowerCase() === pName.trim().toLowerCase());
    const pack = p?.packs[sName.trim().toLowerCase()];
    if (!pack) return;
    if (!packAmount) {
      setPackAmount(String(pack.quantity));
      setPackUnit(pack.unit);
    }
    if (!form.amount) setForm((f) => ({ ...f, amount: String(pack.quantity), amountUnit: pack.unit }));
  };

  const set = (patch: Partial<EntryForm>) => setForm((f) => ({ ...f, ...patch }));
  const built = buildPriceInput(form);
  const pack = form.mode === "each" && parseAmount(packAmount) ? { quantity: parseAmount(packAmount)!, unit: packUnit } : storePack ?? null;
  const preview = built.ok ? normalize(built.input) : null;
  const verdict = preview && product ? judge(preview, product.baseline, verdictSettings, pack) : null;
  // Local stores first (most recent first), then out-of-town ones.
  const recentStores = [...stores.filter((s) => s.local), ...stores.filter((s) => !s.local)].slice(0, 6);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      setError(null);
      const r = await savePriceAction({
        editId: initial.editId,
        productName,
        storeName,
        form,
        isSale,
        paidOn,
        note,
        packSize: form.mode === "each" && parseAmount(packAmount) ? { quantity: parseAmount(packAmount)!, unit: packUnit } : null,
        rememberSize: form.mode === "total" && rememberSize,
        listItemId: initial.listItemId,
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      router.push(receipt ? nextReceiptUrl() : initial.listItemId ? "/" : `/items/${r.data.productId}`);
    });
  }

  // The next receipt step keeps the store and date (one shop, one receipt).
  const nextReceiptUrl = () => `/log?receipt=1&store=${encodeURIComponent(storeName.trim())}&date=${paidOn}`;

  function skip() {
    if (!initial.listItemId) return;
    start(async () => {
      const r = await skipListItemAction(initial.listItemId!);
      if (!r.ok) setError(r.error);
      else router.push(nextReceiptUrl());
    });
  }

  function remove() {
    if (!initial.editId || !confirm("Delete this price?")) return;
    start(async () => {
      const r = await deletePriceAction(initial.editId!);
      if (!r.ok) setError(r.error);
      else router.push(`/items/${r.data.productId}`);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {initial.hint && <Note>{initial.hint}</Note>}
      <label className="block">
        <span className={LABEL}>Item</span>
        <input
          className={INPUT}
          list="log-items"
          value={productName}
          onChange={(e) => setProductName(e.target.value)}
          onBlur={() => prefill(productName, storeName)}
          placeholder="e.g. Chicken thighs"
          autoComplete="off"
          required
        />
        <datalist id="log-items">
          {products.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
        {productName.trim() && !product && <span className="mt-1 block text-[12px] text-muted">New item: it&apos;ll be added.</span>}
      </label>

      <div>
        <span className={LABEL}>Store</span>
        {recentStores.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {recentStores.map((s) => {
              const on = s.name.toLowerCase() === storeName.trim().toLowerCase();
              return (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => {
                    setStoreName(s.name);
                    prefill(productName, s.name);
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full pr-3 pl-1.5 text-[13px] font-semibold ${on ? "bg-ink text-white" : "bg-chip text-ink"}`}
                >
                  <StoreIcon name={s.name} logo={s.logo} size="sm" className="rounded-full" />
                  {s.name}
                </button>
              );
            })}
          </div>
        )}
        <input
          className={INPUT}
          list="log-stores"
          value={storeName}
          onChange={(e) => setStoreName(e.target.value)}
          onBlur={() => prefill(productName, storeName)}
          placeholder="Store"
          autoComplete="off"
          required
        />
        <datalist id="log-stores">
          {stores.map((s) => (
            <option key={s.name} value={s.name} />
          ))}
        </datalist>
        {store && !store.local && <span className="mt-1 block text-[12px] text-muted">Out-of-town store: kept as a record, never your usual price.</span>}
      </div>

      <div>
        <span className={LABEL}>How is the price shown?</span>
        <Segmented value={form.mode} options={MODES} onChange={(mode) => set({ mode })} />
        <p className="mt-1 text-[12px] text-muted">{MODES.find((m) => m.value === form.mode)?.hint}</p>
      </div>

      {form.mode === "multi" ? (
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <label className="block">
            <span className={LABEL}>How many</span>
            <input className={INPUT} inputMode="numeric" value={form.count ?? ""} onChange={(e) => set({ count: e.target.value })} placeholder="2" />
          </label>
          <span className="pb-3 text-muted">for</span>
          <label className="block">
            <span className={LABEL}>Price</span>
            <input className={INPUT} inputMode="decimal" value={form.price} onChange={(e) => set({ price: e.target.value })} placeholder="$7.00" />
          </label>
        </div>
      ) : (
        <label className="block">
          <span className={LABEL}>{form.mode === "total" ? "Price paid" : form.mode === "per" ? "Price" : "Price each"}</span>
          <input
            className={`${INPUT} text-[20px] font-semibold`}
            inputMode="decimal"
            value={form.price}
            onChange={(e) => set({ price: e.target.value })}
            placeholder="$0.00"
            required
          />
        </label>
      )}

      {form.mode === "per" && (
        <div>
          <span className={LABEL}>Per</span>
          <Segmented<PerUnit> value={form.perUnit ?? "kg"} options={PER_UNITS} onChange={(perUnit) => set({ perUnit })} />
        </div>
      )}

      {form.mode === "total" && (
        <div>
          <span className={LABEL}>Weight or volume on the label</span>
          <div className="flex gap-2">
            <input className={INPUT} inputMode="decimal" value={form.amount ?? ""} onChange={(e) => set({ amount: e.target.value })} placeholder="e.g. 2.905" />
            <select className={`${INPUT} w-24`} value={form.amountUnit ?? "kg"} onChange={(e) => set({ amountUnit: e.target.value as UnitCode })} aria-label="Unit">
              {AMOUNT_UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </div>
          {storeName.trim() && (
            <label className="mt-2 flex items-center gap-2 text-[13px] text-muted">
              <input type="checkbox" checked={rememberSize} onChange={(e) => setRememberSize(e.target.checked)} className="h-4 w-4 accent-[#1a1916]" />
              Same size every time at {storeName.trim()}: remember it
            </label>
          )}
        </div>
      )}

      {form.mode === "each" && (
        <div>
          <span className={LABEL}>Size of one (optional)</span>
          <div className="flex gap-2">
            <input className={INPUT} inputMode="decimal" value={packAmount} onChange={(e) => setPackAmount(e.target.value)} placeholder="e.g. 454" />
            <select className={`${INPUT} w-24`} value={packUnit} onChange={(e) => setPackUnit(e.target.value as UnitCode)} aria-label="Unit">
              {PACK_UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </div>
          <p className="mt-1 text-[12px] text-muted">Lets it be compared per kg or L with other stores. Remembered for this store.</p>
        </div>
      )}

      {preview && (
        <div className="flex items-center gap-3 rounded-xl bg-card px-4 py-3 ring-1 ring-line">
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-semibold">{formatUnitPriceInline(preview, unitPref)}</p>
            {verdict?.baseline ? (
              <p className="text-[12px] text-muted">
                vs usual {formatUnitPriceInline(verdict.baseline, unitPref)} at {verdict.baseline.storeName}
              </p>
            ) : (
              <p className="text-[12px] text-muted">{product ? "First regular price for this item" : ""}</p>
            )}
          </div>
          {verdict && <VerdictPill verdict={verdict.verdict} delta={verdict.delta} />}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <span className={LABEL}>Price type</span>
          <Segmented
            value={isSale ? "sale" : "regular"}
            options={[
              { value: "regular", label: "Regular" },
              { value: "sale", label: "Sale" },
            ]}
            onChange={(v) => setIsSale(v === "sale")}
          />
        </div>
        <label className="block">
          <span className={LABEL}>Date</span>
          <input type="date" className={INPUT} value={paidOn} max={localDate()} onChange={(e) => setPaidOn(e.target.value)} required />
        </label>
      </div>

      <label className="block">
        <span className={LABEL}>Note (optional)</span>
        <input className={INPUT} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. family pack" maxLength={500} />
      </label>

      {error && <Note tone="bad">{error}</Note>}

      <button type="submit" className={`${BTN} h-12 w-full text-[15px]`} disabled={pending}>
        {pending
          ? "Saving…"
          : initial.editId
            ? "Save changes"
            : receipt
              ? receipt.left > 1
                ? `Save · next (${receipt.left - 1} left)`
                : "Save · done"
              : initial.listItemId
                ? "Save and take off the list"
                : "Save price"}
      </button>
      {receipt && initial.listItemId && (
        <button type="button" onClick={skip} className={`${BTN_SECONDARY} w-full`} disabled={pending}>
          Skip: didn&apos;t buy it or nothing to log
        </button>
      )}
      {initial.editId && (
        <button type="button" onClick={remove} className={`${BTN_SECONDARY} w-full text-bad`} disabled={pending}>
          Delete this price
        </button>
      )}
    </form>
  );
}
