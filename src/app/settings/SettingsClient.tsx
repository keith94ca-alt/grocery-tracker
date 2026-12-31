"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BTN_SMALL, INPUT, Note, StoreIcon } from "@/components/ui";
import { callAction } from "@/app/call-action";
import { parseBackup } from "@/core/backup";
import type { ActionResult } from "@/core/action-result";
import { deleteStoreAction, mergeStoresAction, renameStoreAction, setFlyerStoresAction, setPostalCodeAction, setStoreLocalAction, setVerdictSettingsAction } from "./actions";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await callAction(fn);
      if (!r.ok) setError(r.error);
      else {
        after?.();
        router.refresh();
      }
    });
  return { pending, error, run };
}

const WINDOWS = [3, 6, 12, 24];
const BANDS = [0.03, 0.05, 0.1];

/** Saved as soon as a choice is made; the choice stays on screen and says it's saved. */
export function VerdictForm({ windowMonths, sameBand }: { windowMonths: number; sameBand: number }) {
  const { pending, error, run } = useAction();
  const [months, setMonths] = useState(windowMonths);
  const [band, setBand] = useState(sameBand);
  const [saved, setSaved] = useState(false);
  const save = (m: number, b: number) => {
    setMonths(m);
    setBand(b);
    setSaved(false);
    run(() => setVerdictSettingsAction(m, b), () => setSaved(true));
  };
  const select = "h-11 shrink-0 rounded-xl border-[1.5px] border-[#b9a9b5] bg-card px-2.5 text-[16px] font-semibold";
  return (
    <div className="space-y-3 text-[15px]">
      <label className="flex items-center justify-between gap-3">
        <span>Usual price = lowest regular price paid in the last</span>
        <select name="windowMonths" value={months} disabled={pending} onChange={(e) => save(Number(e.target.value), band)} className={select}>
          {WINDOWS.map((m) => (
            <option key={m} value={m}>
              {m} months
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center justify-between gap-3">
        <span>&quot;About the same&quot; means within</span>
        <select name="sameBand" value={band} disabled={pending} onChange={(e) => save(months, Number(e.target.value))} className={select}>
          {BANDS.map((b) => (
            <option key={b} value={b}>
              ±{Math.round(b * 100)}%
            </option>
          ))}
        </select>
      </label>
      <p className={`text-[14px] ${error ? "text-bad" : "text-muted"}`} aria-live="polite">
        {error ?? (pending ? "Saving…" : saved ? "Saved. Prices are judged with this now." : "Changes save as soon as you pick.")}
      </p>
    </div>
  );
}

export function PostalCodeForm({ current }: { current: string }) {
  const { pending, error, run } = useAction();
  const [value, setValue] = useState(`${current.slice(0, 3)} ${current.slice(3)}`);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setPostalCodeAction(value));
      }}
    >
      <label className="text-[14px] text-muted" htmlFor="postal">
        Postal code
      </label>
      <input id="postal" className={`${INPUT} h-11! w-32! uppercase`} value={value} onChange={(e) => setValue(e.target.value)} autoComplete="postal-code" />
      <button className={BTN_SMALL} disabled={pending}>
        Save
      </button>
      {error && <span className="text-[14px] text-bad">{error}</span>}
    </form>
  );
}

export function FlyerStores({
  merchants,
  included,
  custom,
}: {
  merchants: { name: string; logo: string | null }[];
  included: string[];
  custom: boolean;
}) {
  const { pending, error, run } = useAction();
  const [chosen, setChosen] = useState(new Set(included));
  if (merchants.length === 0) return null;
  return (
    <details>
      <summary className="cursor-pointer text-[14px] font-semibold">
        Stores to show: {included.length} of {merchants.length}
        {custom ? "" : " (grocery stores)"}
      </summary>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
        {merchants.map(({ name: m, logo }) => (
          <label key={m} className="flex min-h-10 items-center gap-2 py-1 text-[14px]">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-plum"
              checked={chosen.has(m)}
              onChange={(e) => {
                const next = new Set(chosen);
                if (e.target.checked) next.add(m);
                else next.delete(m);
                setChosen(next);
              }}
            />
            <StoreIcon name={m} logo={logo} size="xs" />
            <span className="truncate">{m}</span>
          </label>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <button type="button" className={`${BTN_SMALL} bg-plum! text-white!`} disabled={pending || chosen.size === 0} onClick={() => run(() => setFlyerStoresAction([...chosen]))}>
          Save stores
        </button>
        {custom && (
          <button type="button" className={BTN_SMALL} disabled={pending} onClick={() => run(() => setFlyerStoresAction(null))}>
            Reset to grocery stores
          </button>
        )}
      </div>
      {chosen.size === 0 && <p className="mt-1 text-[14px] text-muted">Pick at least one store.</p>}
      {error && <p className="mt-1 text-[14px] text-bad">{error}</p>}
    </details>
  );
}

export function StoreEditor({
  store,
  others,
}: {
  store: { id: number; name: string; prices: number; local: boolean };
  others: { id: number; name: string }[];
}) {
  const { pending, error, run } = useAction();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(store.name);
  const [into, setInto] = useState("");
  if (!open) {
    return (
      <button type="button" className="h-11 px-2 text-[15px] font-bold text-plum" onClick={() => setOpen(true)}>
        Edit
      </button>
    );
  }
  return (
    <div className="w-full space-y-2 pt-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => renameStoreAction(store.id, name), () => setOpen(false));
        }}
      >
        <input className={`${INPUT} h-11!`} value={name} onChange={(e) => setName(e.target.value)} aria-label="Store name" />
        <button className={BTN_SMALL} disabled={pending}>
          Rename
        </button>
      </form>
      <label className="flex items-start gap-3 rounded-xl bg-chip px-3 py-2.5 text-[14px]">
        <input
          type="checkbox"
          className="mt-0.5 h-5 w-5 shrink-0 accent-plum"
          checked={!store.local}
          disabled={pending}
          onChange={(e) => run(() => setStoreLocalAction(store.id, !e.target.checked))}
        />
        <span>
          <b>Out of town</b>
          <span className="block text-muted">Only shopped here on a trip: keep its prices as a record, never use them as our usual price.</span>
        </span>
      </label>
      {others.length > 0 && (
        <div className="flex gap-2">
          <select className={`${INPUT} h-11!`} value={into} onChange={(e) => setInto(e.target.value)} aria-label="Merge into">
            <option value="">Merge into…</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={BTN_SMALL}
            disabled={pending || !into}
            onClick={() => {
              const target = others.find((o) => String(o.id) === into);
              if (!target || !confirm(`Move all ${store.prices} prices from "${store.name}" to "${target.name}" and remove "${store.name}"?`)) return;
              run(() => mergeStoresAction(store.id, target.id));
            }}
          >
            Merge
          </button>
        </div>
      )}
      <div className="flex justify-between">
        {store.prices === 0 ? (
          <button type="button" className="text-[14px] font-semibold text-bad" disabled={pending} onClick={() => run(() => deleteStoreAction(store.id))}>
            Delete store
          </button>
        ) : (
          <span />
        )}
        <button type="button" className="text-[14px] font-semibold text-muted" onClick={() => setOpen(false)}>
          Done
        </button>
      </div>
      {error && <Note tone="bad">{error}</Note>}
    </div>
  );
}

interface Counts {
  products: number;
  prices: number;
  stores: number;
  listItems: number;
}
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const describe = (c: Counts) => `${count(c.products, "item")}, ${count(c.prices, "price")}, ${count(c.stores, "store")} and ${count(c.listItems, "list entry", "list entries")}`;

export function RestorePanel({ now, last }: { now: Counts; last: (Counts & { when: string }) | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  async function send(url: string, body: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(answer.error ?? `That didn't work (${res.status}). Nothing was changed.`);
      setMsg({ tone: "good", text: `Now holding ${describe(answer)}.` });
      router.refresh();
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof TypeError ? "No signal. Try again in a moment." : e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File) {
    setMsg(null);
    const text = await file.text();
    let raw: unknown = null;
    try {
      raw = JSON.parse(text);
    } catch {
      // not JSON: parseBackup says so
    }
    const parsed = parseBackup(raw);
    if (!parsed.ok) return setMsg({ tone: "bad", text: parsed.error });
    const b = parsed.backup;
    const then = { products: b.products.length, prices: b.prices.length, stores: b.stores.length, listItems: b.listItems.length };
    if (!confirm(`Replace what's here now (${describe(now)}) with "${file.name}" (${describe(then)})? A safety copy is kept.`)) return;
    await send("/api/backup/restore", text);
  }

  return (
    <div className="space-y-2 px-4 py-3">
      <label className={`flex h-11 items-center justify-center text-[14px] font-semibold text-muted ${busy ? "opacity-50" : "cursor-pointer underline-offset-2 active:underline"}`}>
        {busy ? "Working…" : "Restore from a backup file…"}
        <input
          type="file"
          accept="application/json,.json"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void restore(f);
          }}
        />
      </label>
      {last && (
        <button
          type="button"
          disabled={busy}
          className="min-h-11 w-full text-center text-[14px] text-muted disabled:opacity-50"
          onClick={() => {
            if (confirm(`Put back what was here before the last restore or import (${describe(last)})?`)) void send("/api/backup/undo", "{}");
          }}
        >
          Safety copy from {last.when}: {describe(last)}. <b className="font-semibold underline underline-offset-2">Put it back</b>
        </button>
      )}
      {msg && <Note tone={msg.tone}>{msg.text}</Note>}
    </div>
  );
}
