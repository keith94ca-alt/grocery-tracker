"use client";

import { goBack, replaceTo } from "@/components/nav-history";
import { useSuggest } from "@/components/useSuggest";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  addToListAction,
  deletePackSizeAction,
  deleteProductAction,
  forgetBarcodeAction,
  mergeProductAction,
  setFlyerSizeAction,
  setMatchAction,
  updateProductAction,
} from "@/app/actions";
import { callAction } from "@/app/call-action";
import { PhotoButton } from "@/components/PhotoViewer";
import { BAR_BUTTON, BTN, BTN_SECONDARY, BTN_SMALL, Card, Ends, INPUT, LABEL, LINK_BUTTON, Note, OtherUnit, PriceTag, RegularPrice, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import type { ActionResult } from "@/core/action-result";
import { formatCode } from "@/core/barcode";
import type { UnitPreference } from "@/core/prices";
import { packLabel } from "@/core/flyer";
import { findByName } from "@/core/names";
import { parseOptionalSize } from "@/core/price-entry";
import type { UnitCode } from "@/core/units";
import type { SpecialView } from "@/server/pricing";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = <T,>(fn: () => Promise<ActionResult<T>>, after?: (data: T) => void) =>
    start(async () => {
      setError(null);
      const r = await callAction(fn);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      if (after) after(r.data);
      else router.refresh();
    });
  return { pending, error, run, router };
}

export function AddToListButton({ name, onList }: { name: string; onList: boolean }) {
  const { pending, error, run } = useAction();
  if (onList) return <span className="narrow inline-flex h-12 items-center justify-center rounded-2xl border-[1.5px] border-white/30 px-3 text-[15px] font-bold whitespace-nowrap text-white">✓ On shopping list</span>;
  return (
    <>
      <button type="button" className={`${BAR_BUTTON} h-12 px-3 whitespace-nowrap`} disabled={pending} onClick={() => run(() => addToListAction(name))}>
        {pending ? "Adding…" : "+ Shopping list"}
      </button>
      {error && <p className="col-span-2 text-[14px] font-semibold text-white">{error}</p>}
    </>
  );
}

const SIZE_UNITS = ["g", "kg", "lb", "oz", "mL", "L"] as const;

export function SpecialRow({ special: s, productId, pref }: { special: SpecialView; productId: number; pref: UnitPreference }) {
  const { pending, error, run } = useAction();
  const [sizing, setSizing] = useState(false);
  const [amount, setAmount] = useState(s.sizeOverride ? String(s.sizeOverride.quantity) : "");
  const [unit, setUnit] = useState<UnitCode>(s.sizeOverride?.unit ?? "g");
  const [sizeError, setSizeError] = useState<string | null>(null);
  const needsSize = !s.sizeKnown || s.judgement.verdict === "unknown";

  return (
    <div className={`border-line px-4 py-3 [&:not(:first-child)]:border-t ${pending ? "opacity-60" : ""}`}>
      <div className="flex items-start gap-3">
        <PhotoButton
          src={s.imageUrl}
          info={{ storeName: s.storeName, storeLogo: s.storeLogo, priceText: s.priceText, name: s.name, saleStory: s.saleStory, regularCents: s.regularCents, validTo: s.validTo, flippUrl: s.flippUrl }}
          className="h-[5.25rem] w-[5.25rem] rounded-2xl ring-1 ring-line"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[16px] font-bold">
            <StoreIcon name={s.storeName} logo={s.storeLogo} size="sm" />
            <span className="min-w-0 flex-1 truncate">{s.storeName}</span>
            <VerdictPill verdict={s.judgement.verdict} delta={s.judgement.delta} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {s.judgement.verdict === "good" ? (
              <>
                <PriceTag price={s.price} pref={pref} />
                <OtherUnit price={s.price} pref={pref} className="text-[14px]" />
              </>
            ) : (
              <span className="text-[18px]">
                <UnitPrice price={s.price} pref={pref} />
              </span>
            )}
          </div>
          <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-muted">
            <span className="font-semibold text-ink">{s.priceText}</span> · {s.name}
          </p>
          <p className="flex flex-wrap gap-x-2 text-[13.5px] text-muted">
            <Ends validTo={s.validTo} />
            {s.sizeOverride && <span>your size</span>}
            {!s.sizeOverride && packLabel(s.input, s.multiBuy) && (
              <span>
                {packLabel(s.input, s.multiBuy)}
                {s.bulk && " case"}
              </span>
            )}
            <RegularPrice priceCents={s.input.priceCents} regularCents={s.regularCents} />
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={BTN_SMALL} disabled={pending} onClick={() => run(() => setMatchAction(productId, s.flyerKey, "rejected"))}>
          Not this item
        </button>
        {(needsSize || s.sizeOverride) && (
          <button type="button" className={BTN_SMALL} onClick={() => setSizing(!sizing)}>
            {s.sizeOverride ? "Change size" : "Add size to compare"}
          </button>
        )}
        {s.pageUrl && (
          <a href={s.pageUrl} target="_blank" rel="noreferrer" className={BTN_SMALL}>
            Flyer ↗
          </a>
        )}
      </div>
      {sizing && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const size = parseOptionalSize(amount, unit);
            setSizeError(size.ok ? null : size.error);
            if (size.ok) run(() => setFlyerSizeAction(s.flyerKey, s.storeName, size.size), () => setSizing(false));
          }}
        >
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="Size" aria-label="Size" className={`${INPUT} h-11! w-24!`} />
          <select value={unit} onChange={(e) => setUnit(e.target.value as UnitCode)} aria-label="Unit" className={`${INPUT} h-11! w-24!`}>
            {SIZE_UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
          <button className={`${BTN} h-11`} disabled={pending}>
            Save
          </button>
        </form>
      )}
      {(sizeError ?? error) && <p className="mt-1 text-[14px] text-bad">{sizeError ?? error}</p>}
    </div>
  );
}

export function HiddenMatches({ productId, keys }: { productId: number; keys: string[] }) {
  const { pending, error, run } = useAction();
  return (
    <details className="mt-2 text-[14px] text-muted">
      <summary className="cursor-pointer">
        {keys.length} flyer item{keys.length === 1 ? "" : "s"} marked &quot;not this item&quot;
      </summary>
      <ul className="mt-1 space-y-1">
        {keys.map((k) => (
          <li key={k} className="flex items-center justify-between gap-2">
            <span className="truncate">{k}</span>
            <button type="button" className={BTN_SMALL} disabled={pending} onClick={() => run(() => setMatchAction(productId, k, null))}>
              Undo
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="mt-1 text-bad">{error}</p>}
    </details>
  );
}

export function DeletePackButton({ id }: { id: number }) {
  const { pending, error, run } = useAction();
  return (
    <>
      {error && <span className="text-[14px] text-bad">Not saved</span>}
      <button type="button" className={BTN_SMALL} disabled={pending} onClick={() => run(() => deletePackSizeAction(id))}>
        Forget
      </button>
    </>
  );
}

const KINDS = [
  { value: "mass", label: "per kg / lb" },
  { value: "volume", label: "per L" },
  { value: "count", label: "each" },
];

export function ItemEditor({
  productId,
  name,
  category,
  kind,
  categories,
  others,
}: {
  productId: number;
  name: string;
  category: string;
  kind: string;
  categories: string[];
  others: { id: number; name: string }[];
}) {
  const { pending, error, run, router } = useAction();
  const [form, setForm] = useState({ name, category, kind });
  const [into, setInto] = useState("");
  const mergeSuggest = useSuggest({ value: into, onChange: setInto, options: others.map((o) => o.name) });
  const target = findByName(others, into, { loose: true });
  const intoId = target?.id;

  return (
    <Card className="space-y-4 px-4 py-4">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateProductAction(productId, form));
        }}
      >
        <label className="block">
          <span className={LABEL}>Name</span>
          <input className={INPUT} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className={LABEL}>Category</span>
            <select className={INPUT} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={LABEL}>Compare</span>
            <select className={INPUT} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className={`${BTN} w-full`} disabled={pending}>
          Save changes
        </button>
      </form>

      {others.length > 0 && (
        <div className="border-t border-line pt-4">
          <span className={LABEL}>Same thing as another item?</span>
          <div className="flex gap-2">
            <input {...mergeSuggest.input} className={INPUT} placeholder="Merge into…" aria-label="Merge into" />
            <button
              type="button"
              className={BTN_SECONDARY}
              disabled={pending || !intoId}
              onClick={() => {
                if (!target || !intoId || !confirm(`Move all prices of "${name}" into "${target.name}" and remove "${name}"?`)) return;
                run(() => mergeProductAction(productId, intoId), (d) => replaceTo(router, `/items/${d.intoId}`));
              }}
            >
              Merge
            </button>
          </div>
          {mergeSuggest.list}
        </div>
      )}

      <div className="border-t border-line pt-4">
        <button
          type="button"
          className="-my-2 h-11 text-[15px] font-semibold text-bad"
          disabled={pending}
          onClick={() => {
            if (!confirm(`Delete "${name}" and all its prices? This can't be undone.`)) return;
            run(() => deleteProductAction(productId), () => goBack(router, "/items"));
          }}
        >
          Delete item and its prices
        </button>
      </div>
      {error && <Note tone="bad">{error}</Note>}
    </Card>
  );
}

/** The barcodes that open this item, each with a way to forget it (scanned onto the wrong item). */
export function Barcodes({ codes }: { codes: string[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted">
      <span>Barcode{codes.length > 1 ? "s" : ""}:</span>
      {codes.map((c) => (
        <span key={c} className="inline-flex items-center gap-1">
          <span className="narrow font-semibold text-ink tabular-nums">{formatCode(c)}</span>
          <button
            type="button"
            disabled={busy}
            aria-label={`Forget barcode ${formatCode(c)}`}
            onClick={() =>
              start(async () => {
                await forgetBarcodeAction(c);
                router.refresh();
              })
            }
            className={LINK_BUTTON}
          >
            Forget
          </button>
        </span>
      ))}
    </p>
  );
}
