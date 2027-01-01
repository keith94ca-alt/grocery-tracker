"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deletePriceAction, findBarcodeAction, savePriceAction, skipListItemAction } from "@/app/actions";
import { callAction } from "@/app/call-action";
import { BTN_SECONDARY, BTN_TAG, Card, INPUT, LABEL, Note, PILL, PILL_OFF, PILL_ON, SignPrice, StoreIcon, VerdictPill } from "@/components/ui";
import { formatCode } from "@/core/barcode";
import { formatDate, localDate, meantPastDate, specialEnds } from "@/core/dates";
import { AMOUNT_UNITS, PER_UNITS, buildPriceInput, parseAmount, parseOptionalSize, type EntryForm, type EntryMode, type PerUnit } from "@/core/price-entry";
import { matchesProduct } from "@/core/match";
import { findByName, nameKey, storeKey } from "@/core/names";
import { formatCents, formatUnitPrice, formatUnitPriceInline, normalize, type UnitPreference } from "@/core/prices";
import { type Amount, formatAmount, isAmount } from "@/core/quantity";
import { unusualPrice } from "@/core/sanity";
import type { TagResult } from "@/core/tag";
import { boughtAmount, expectedFor, paidFor } from "@/core/trip";
import { type UnitCode, kindOf } from "@/core/units";
import { judge, type VerdictSettings } from "@/core/verdict";
import type { LogInitial, LogProduct, ReceiptState } from "@/server/log";
import { goBack, previousPage, replaceTo } from "@/components/nav-history";
import { useSuggest } from "@/components/useSuggest";
import TagCamera from "./TagCamera";

const MODES: { value: EntryMode; label: string; hint: string }[] = [
  { value: "total", label: "Total", hint: "Price on the label + the weight (Costco, meat counter)" },
  { value: "per", label: "Per kg / lb", hint: "Shelf price per kg, lb or 100 g" },
  { value: "each", label: "Each", hint: "Price for one item or package" },
  { value: "multi", label: "Multi-buy", hint: "e.g. 2 for $7" },
];
const PACK_UNITS: UnitCode[] = ["g", "kg", "lb", "oz", "mL", "L"];

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 rounded-2xl bg-chip p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`narrow h-11 min-w-0 flex-1 rounded-xl px-1 text-[15px] whitespace-nowrap transition-colors ${o.value === value ? "bg-brand font-bold text-white" : "font-semibold text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const newKey = () => (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** The form was opened from this item's page (or an edit from it). */
function cameFromItem(productId: number): boolean {
  return previousPage(location.pathname) === `/items/${productId}`;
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
  const [packAmount, setPackAmount] = useState(initial.size?.amount ?? "");
  const [packUnit, setPackUnit] = useState<UnitCode>(initial.size?.unit ?? "g");
  // Saving again after a lost reply must correct the same price, not add a second one.
  const [clientKey] = useState(newKey);
  // How much was bought, only when logging off the list. Starts at what was planned.
  const [boughtText, setBoughtText] = useState<{ each?: string; weight?: string }>(() => {
    const planned = initial.trip?.amount;
    return !planned ? {} : planned.unit === "each" ? { each: String(planned.quantity) } : { weight: String(planned.quantity) };
  });
  const plannedUnit = initial.trip?.amount && initial.trip.amount.unit !== "each" ? initial.trip.amount.unit : null;
  /** the odd-looking price we've already asked about */
  const [asked, setAsked] = useState<string | null>(null);
  const [rememberSize, setRememberSize] = useState(false);
  /** what the last label photo said, shown until the form is saved */
  const [fromLabel, setFromLabel] = useState<{ summary: string; warnings: string[]; notes: string[]; missing: boolean; name: string | null } | null>(null);
  /** the store's item number from a scanned barcode: saved with the price, so next time the item fills itself in */
  const [labelCode, setLabelCode] = useState<string | null>(null);
  /** a package's own barcode: remembered for the item this price is saved for */
  const [barcode, setBarcode] = useState<{ code: string; known: string | null; suggestion: string | null } | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);

  async function applyBarcode(text: string, format: string) {
    setBarcodeError(null);
    const r = await findBarcodeAction(text, format).catch(() => null);
    if (!r) return setBarcodeError("No signal: the barcode can't be looked up. Type the item instead.");
    if (!r.ok) return setBarcodeError(r.error);
    const known = r.data.product?.name ?? null;
    setBarcode({ code: r.data.code, known, suggestion: null });
    if (known) {
      setProductName(known);
      prefill(known, storeName);
      return;
    }
    // New: a name from Open Food Facts if it answers quickly, offered (never filled in without asking)
    fetch(`/api/barcode-name?code=${r.data.code}`, { signal: AbortSignal.timeout(4000) })
      .then((x) => x.json())
      .then((j: { name: string | null }) => j.name && setBarcode((b) => (b && b.code === r.data.code ? { ...b, suggestion: j.name } : b)))
      .catch(() => {});
  }

  function applyLabel(r: Extract<TagResult, { ok: true }>) {
    setForm(r.form);
    if (r.size) {
      setPackAmount(r.size.amount);
      setPackUnit(r.size.unit);
    }
    setIsSale(r.isSale);
    setAsked(null);
    setError(null);
    setLabelCode(r.code ?? null);
    // Scanned before: the barcode's item number says what it is (and where, if no store is picked yet).
    if (r.known && !productName.trim()) setProductName(r.known.productName);
    if (r.known && !storeName.trim()) setStoreName(r.known.storeName);
    // Only an item we already have: a label's "CKN THGH BNLS" shouldn't become a new item.
    const match = !productName.trim() && !r.known && r.name ? products.filter((p) => matchesProduct(r.name!, p.name)).sort((a, b) => b.name.length - a.name.length)[0] : undefined;
    if (match) setProductName(match.name);
    setFromLabel({ summary: r.summary, warnings: r.warnings, notes: r.notes ?? [], missing: r.missing === "weight", name: !productName.trim() && !match && !r.known ? r.name : null });
    if (r.missing === "weight") setTimeout(() => document.getElementById("label-weight")?.focus(), 50);
  }

  const itemSuggest = useSuggest({ value: productName, onChange: setProductName, options: products.map((p) => p.name), onPick: (v) => prefill(v, storeName) });
  const storeSuggest = useSuggest({ value: storeName, onChange: setStoreName, options: stores.map((s) => s.name), onPick: (v) => prefill(productName, v) });

  const product = findByName(products, productName, { loose: true });
  const store = stores.find((s) => storeKey(s.name) === storeKey(storeName));
  const storePack = product?.packs[store?.name.toLowerCase() ?? ""];

  // Prefill a remembered size when the item or store changes (only into empty fields).
  const prefill = (pName: string, sName: string) => {
    const p = findByName(products, pName, { loose: true });
    const pack = p?.packs[stores.find((s) => storeKey(s.name) === storeKey(sName))?.name.toLowerCase() ?? ""];
    if (!pack) return;
    if (!packAmount) {
      setPackAmount(String(pack.quantity));
      setPackUnit(pack.unit);
    }
    if (!form.amount) setForm((f) => ({ ...f, amount: String(pack.quantity), amountUnit: pack.unit }));
  };

  const set = (patch: Partial<EntryForm>) => setForm((f) => ({ ...f, ...patch }));
  const built = buildPriceInput(form);
  const size = form.mode === "each" ? parseOptionalSize(packAmount, packUnit) : null;
  const pack = (size?.ok && size.size) || storePack || null;
  const preview = built.ok ? normalize(built.input) : null;
  const verdict = preview && product ? judge(preview, product.baseline, verdictSettings, pack) : null;
  const question = built.ok && preview ? unusualPrice(built.input, preview, product?.baseline ?? null, pack) : null;
  // A weighed pack says how much it is; a shelf price ($/kg, each) doesn't.
  const asks: "each" | "weight" | null = !initial.trip || form.mode === "total" ? null : form.mode === "per" ? "weight" : "each";
  const perVolume = form.perUnit === "L" || form.perUnit === "100mL";
  const boughtUnit: UnitCode = asks === "each" ? "each" : plannedUnit && (kindOf(plannedUnit) === "volume") === perVolume ? plannedUnit : perVolume ? "L" : form.perUnit === "lb" ? "lb" : "kg";
  const boughtValue = asks === "each" ? (boughtText.each ?? (form.mode === "multi" ? (form.count ?? "") : "1")) : (boughtText.weight ?? "");
  const boughtRaw = asks ? { quantity: parseAmount(boughtValue, boughtUnit), unit: boughtUnit } : null;
  const bought: Amount | null = boughtRaw && isAmount(boughtRaw) ? boughtRaw : null;
  const boughtBad = asks !== null && boughtValue.trim() !== "" && !bought;
  const tripCents = initial.trip && built.ok ? paidFor(built.input, bought) : null;
  const expected = initial.trip?.expected && built.ok ? { ...initial.trip.expected, cents: expectedFor(initial.trip.expected, boughtAmount(built.input, bought)) } : null;
  const askNow = question !== null && asked === question;
  // Local stores first (most recent first), then out-of-town ones.
  const recentStores = [...stores.filter((s) => s.local), ...stores.filter((s) => !s.local)].slice(0, 6);

  // A date after today: say so in words and offer the date that was probably meant (no browser popup).
  const today = localDate();
  const futureDate = paidOn > today;
  const meant = meantPastDate(paidOn, today);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (futureDate) return document.getElementById("log-date")?.focus();
    if (size && !size.ok) return setError(size.error);
    if (boughtBad) return setError("Can't read how much you bought. Type a number, or leave it empty.");
    if (question && !askNow) {
      setError(null);
      return setAsked(question);
    }
    start(async () => {
      setError(null);
      const r = await callAction(() => savePriceAction({
        editId: initial.editId,
        productName,
        storeName,
        form,
        isSale,
        paidOn,
        note,
        packSize: size?.ok ? size.size : null,
        rememberSize: form.mode === "total" && rememberSize,
        listItemId: initial.listItemId,
        clientKey,
        bought,
        labelCode: labelCode && store ? labelCode : null,
        productCode: barcode ? barcode.code : null,
      }));
      if (!r.ok) {
        setError(r.error);
        return;
      }
      const itemPage = `/items/${r.data.productId}`;
      // A receipt moves on to the next item in place; otherwise back to where the form was opened
      // (the item, the list), so the phone's back button doesn't land on the form again.
      if (receipt) replaceTo(router, nextReceiptUrl());
      else if (initial.listItemId) goBack(router, "/");
      else if (cameFromItem(r.data.productId)) goBack(router, itemPage);
      else replaceTo(router, itemPage);
    });
  }

  // The next receipt step keeps the store and date (one shop, one receipt).
  const nextReceiptUrl = () => `/log?receipt=1&store=${encodeURIComponent(storeName.trim())}&date=${paidOn}`;

  function skip(what: "bought" | "not-bought") {
    if (!initial.listItemId) return;
    start(async () => {
      setError(null);
      const r = await callAction(() => skipListItemAction(initial.listItemId!, what));
      if (!r.ok) setError(r.error);
      else replaceTo(router, nextReceiptUrl());
    });
  }

  function remove() {
    if (!initial.editId || !confirm("Delete this price?")) return;
    start(async () => {
      const r = await callAction(() => deletePriceAction(initial.editId!));
      if (!r.ok) setError(r.error);
      else goBack(router, `/items/${r.data.productId}`);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3.5">
      {initial.hint && <Note>{initial.hint}</Note>}
      {initial.offer && storeKey(storeName) !== storeKey(initial.offer.storeName) && (
        <button
          type="button"
          className="block w-full rounded-2xl bg-tag px-4 py-3 text-left text-[15px] leading-snug text-ink active:opacity-80"
          onClick={() => {
            setStoreName(initial.offer!.storeName);
            setForm(initial.offer!.form);
            setIsSale(true);
          }}
        >
          On special at {initial.offer.storeName}, {initial.offer.priceText}{initial.offer.validTo && <> ({specialEnds(initial.offer.validTo)})</>}. <b className="font-bold underline underline-offset-2">Bought it there?</b>
        </button>
      )}
      <Card className="space-y-4 p-4">
      <label className="block">
        <span className={LABEL}>Item</span>
        <input
          {...itemSuggest.input}
          className={INPUT}
          onBlur={() => {
            itemSuggest.input.onBlur();
            prefill(productName, storeName);
          }}
          placeholder="e.g. Chicken thighs"
          aria-label="Item"
          required
        />
        {itemSuggest.list}
        {productName.trim() && !product && <span className="mt-1 block text-[14px] text-muted">New item: it&apos;ll be added.</span>}
        {product && nameKey(product.name) !== nameKey(productName) && <span className="mt-1 block text-[14px] text-muted">Saved under {product.name}.</span>}
      </label>

      <div>
        <span className={LABEL}>Store</span>
        {recentStores.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {recentStores.map((s) => {
              const on = storeKey(s.name) === storeKey(storeName);
              return (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => {
                    setStoreName(s.name);
                    prefill(productName, s.name);
                  }}
                  className={`${PILL} narrow h-10 gap-1.5 pr-3.5 pl-1.5 text-[15px] ${on ? PILL_ON : PILL_OFF}`}
                >
                  <StoreIcon name={s.name} logo={s.logo} size="sm" className="rounded-full!" />
                  {s.name}
                </button>
              );
            })}
          </div>
        )}
        <input
          {...storeSuggest.input}
          className={INPUT}
          onBlur={() => {
            storeSuggest.input.onBlur();
            prefill(productName, storeName);
          }}
          placeholder="Store"
          aria-label="Store"
          required
        />
        {storeSuggest.list}
        {store && !store.local && <span className="mt-1 block text-[14px] text-muted">Out-of-town store: kept as a record, never your usual price.</span>}
      </div>
      </Card>

      <Card className="space-y-4 p-4">
      <TagCamera storeName={storeName} onRead={applyLabel} onProduct={(text, format) => void applyBarcode(text, format)} />
      {barcodeError && <Note tone="bad">{barcodeError}</Note>}
      {barcode && (
        <Note>
          <b className="font-semibold">Barcode {formatCode(barcode.code)}</b>
          {barcode.known ? (
            <>: that&apos;s {barcode.known}.</>
          ) : (
            <>
              : new. It&apos;ll be remembered for the item you save this price for.
              {barcode.suggestion && !productName.trim() && (
                <button type="button" onClick={() => setProductName(barcode.suggestion!)} className="mt-1.5 flex min-h-11 w-full items-center gap-2 rounded-xl bg-card px-3 text-left active:opacity-70">
                  <span className="text-muted">Use</span> <b className="min-w-0 flex-1 truncate">{barcode.suggestion}</b>
                </button>
              )}
            </>
          )}
        </Note>
      )}
      {fromLabel && (
        <Note tone={fromLabel.warnings.length ? "bad" : undefined}>
          <b className="font-semibold">From the label: {fromLabel.summary}.</b>{" "}
          {fromLabel.missing ? "The weight couldn't be read: type it in below from the label." : "Check it before saving."}
          {fromLabel.notes.map((n) => (
            <span key={n} className="mt-1 block">
              {n}
            </span>
          ))}
          {fromLabel.warnings.map((w) => (
            <span key={w} className="mt-1 block">
              {w}
            </span>
          ))}
          {fromLabel.name && <span className="mt-1 block">The label says &ldquo;{fromLabel.name}&rdquo;: type which item that is above.</span>}
        </Note>
      )}

      <div>
        <span className={LABEL}>How is the price shown?</span>
        <Segmented value={form.mode} options={MODES} onChange={(mode) => set({ mode })} />
        <p className="mt-1 text-[14px] text-muted">{MODES.find((m) => m.value === form.mode)?.hint}</p>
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
            className={`${INPUT} price h-16! rounded-2xl! px-4! text-[32px]! placeholder:text-muted/60`}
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
            <input className={INPUT} inputMode="decimal" value={form.amount ?? ""} onChange={(e) => set({ amount: e.target.value })} id="label-weight" placeholder="e.g. 2.905" aria-label="Weight or volume on the label" />
            <select className={`${INPUT} w-24! shrink-0`} value={form.amountUnit ?? "kg"} onChange={(e) => set({ amountUnit: e.target.value as UnitCode })} aria-label="Unit">
              {AMOUNT_UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </div>
          {storeName.trim() && (
            <label className="mt-1 flex min-h-11 items-center gap-3 text-[14px] text-muted">
              <input type="checkbox" checked={rememberSize} onChange={(e) => setRememberSize(e.target.checked)} className="h-5 w-5 shrink-0 accent-brand" />
              Same size every time at {storeName.trim()}: remember it
            </label>
          )}
        </div>
      )}

      {form.mode === "each" && (
        <div>
          <span className={LABEL}>Size of one (optional)</span>
          <div className="flex gap-2">
            <input className={INPUT} inputMode="decimal" value={packAmount} onChange={(e) => setPackAmount(e.target.value)} placeholder="e.g. 454" aria-label="Size of one" />
            <select className={`${INPUT} w-24! shrink-0`} value={packUnit} onChange={(e) => setPackUnit(e.target.value as UnitCode)} aria-label="Unit">
              {PACK_UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </div>
          {size && !size.ok && <p className="mt-1 text-[14px] text-bad">{size.error}</p>}
          <p className="mt-1 text-[14px] text-muted">Lets it be compared per kg or L with other stores. Remembered for this store.</p>
        </div>
      )}

      {asks && (
        <label className="block">
          <span className={LABEL}>{asks === "each" ? "How many did you buy?" : "How much did you buy? (optional)"}</span>
          <span className="flex items-center gap-2">
            <input
              className={`${INPUT} w-24! shrink-0`}
              inputMode={asks === "each" ? "numeric" : "decimal"}
              value={boughtValue}
              onChange={(e) => setBoughtText((b) => ({ ...b, [asks]: e.target.value }))}
              placeholder={asks === "each" ? "1" : "e.g. 1.5"}
            />
            {asks === "weight" && <span className="text-[14px] text-muted">{boughtUnit}</span>}
          </span>
          <span className="mt-1 block text-[14px] text-muted">For the trip total. It doesn&apos;t change the price above.</span>
        </label>
      )}

      {preview && (
        <div className="flex items-center gap-3 rounded-2xl bg-chip px-4 py-3">
          <div className="min-w-0 flex-1">
            <p>
              <SignPrice text={formatUnitPrice(preview, unitPref).primary} className="text-[28px] leading-none" />
              {formatUnitPrice(preview, unitPref).secondary && <span className="narrow font-semibold text-muted"> ({formatUnitPrice(preview, unitPref).secondary})</span>}
            </p>
            {verdict?.baseline ? (
              <p className="mt-0.5 text-[14px] text-muted">
                vs usual {formatUnitPriceInline(verdict.baseline, unitPref)} at {verdict.baseline.storeName}
              </p>
            ) : (
              <p className="mt-0.5 text-[14px] text-muted">{isSale ? "A sale price is kept as a record, not as your usual price" : product ? "First regular price for this item" : ""}</p>
            )}
          </div>
          {verdict && <VerdictPill verdict={verdict.verdict} delta={verdict.delta} />}
        </div>
      )}
      {tripCents !== null && (
        <p className="px-1 text-[15px] leading-snug text-muted">
          This trip: <b className="font-semibold text-ink">{formatCents(tripCents)}</b>
          {bought && (bought.unit !== "each" || bought.quantity > 1) && ` for ${formatAmount(bought)}`}
          {expected &&
            (tripCents === expected.cents
              ? ", the cheapest we knew of."
              : `, ${formatCents(Math.abs(tripCents - expected.cents))} ${tripCents > expected.cents ? "more" : "less"} than ${expected.storeName} (${formatCents(expected.cents)}).`)}
        </p>
      )}

      </Card>

      <Card className="space-y-4 p-4">
      <div className="grid grid-cols-2 gap-2.5">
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
          <input
            id="log-date"
            type="date"
            className={`${INPUT} ${futureDate ? "border-bad! focus:ring-bad/15!" : ""}`}
            value={paidOn}
            onChange={(e) => setPaidOn(e.target.value)}
            aria-invalid={futureDate}
            aria-describedby={futureDate ? "log-date-problem" : undefined}
            required
          />
        </label>
      </div>
      {futureDate && (
        <div id="log-date-problem" role="alert" className="rounded-2xl bg-bad-bg px-4 py-3 text-[15px] leading-snug text-bad">
          <b>{formatDate(paidOn, today)} hasn&apos;t happened yet.</b> Pick the day you paid.
          <div className="mt-2 flex flex-wrap gap-2">
            {meant && (
              <button type="button" onClick={() => setPaidOn(meant)} className="inline-flex h-11 items-center rounded-xl bg-bad px-4 text-[15px] font-bold text-white active:opacity-80">
                Use {formatDate(meant, today)}
              </button>
            )}
            <button type="button" onClick={() => setPaidOn(today)} className="inline-flex h-11 items-center rounded-xl border-[1.5px] border-bad/40 bg-card px-4 text-[15px] font-bold text-bad active:opacity-80">
              Today
            </button>
          </div>
        </div>
      )}

      <label className="block">
        <span className={LABEL}>Note (optional)</span>
        <input className={INPUT} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. family pack" maxLength={500} />
      </label>
      </Card>

      {!built.ok && form.price.trim() && (form.amount?.trim() || form.mode !== "total") && <p className="text-[14px] text-bad">{built.error}</p>}
      {askNow && <Note tone="bad">{question}</Note>}
      {error && <Note tone="bad">{error}</Note>}

      <button type="submit" className={`${BTN_TAG} w-full`} disabled={pending}>
        {pending
          ? "Saving…"
          : askNow
            ? "Yes, that's right: save it"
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
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => skip("not-bought")} className={BTN_SECONDARY} disabled={pending}>
            Didn&apos;t buy it
          </button>
          <button type="button" onClick={() => skip("bought")} className={BTN_SECONDARY} disabled={pending}>
            Bought, don&apos;t log
          </button>
          <p className="col-span-2 text-center text-[13px] text-muted">&ldquo;Didn&apos;t buy it&rdquo; puts it back on the list.</p>
        </div>
      )}
      {initial.editId && (
        <button type="button" onClick={remove} className={`${BTN_SECONDARY} w-full text-bad`} disabled={pending}>
          Delete this price
        </button>
      )}
    </form>
  );
}
