"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BTN_SMALL, INPUT, Note, StoreIcon } from "@/components/ui";
import type { ActionResult } from "@/core/action-result";
import { deleteStoreAction, mergeStoresAction, renameStoreAction, setFlyerStoresAction, setPostalCodeAction, setStoreLocalAction } from "./actions";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error);
      else {
        after?.();
        router.refresh();
      }
    });
  return { pending, error, run };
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
      <label className="text-[13px] text-muted" htmlFor="postal">
        Postal code
      </label>
      <input id="postal" className={`${INPUT} h-9 w-28 uppercase`} value={value} onChange={(e) => setValue(e.target.value)} autoComplete="postal-code" />
      <button className={BTN_SMALL} disabled={pending}>
        Save
      </button>
      {error && <span className="text-[12px] text-bad">{error}</span>}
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
      <summary className="cursor-pointer text-[13px] font-semibold">
        Stores to show: {included.length} of {merchants.length}
        {custom ? "" : " (grocery stores)"}
      </summary>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
        {merchants.map(({ name: m, logo }) => (
          <label key={m} className="flex items-center gap-2 py-1 text-[13px]">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#1a1916]"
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
        <button type="button" className={`${BTN_SMALL} bg-ink text-white`} disabled={pending} onClick={() => run(() => setFlyerStoresAction([...chosen]))}>
          Save stores
        </button>
        {custom && (
          <button type="button" className={BTN_SMALL} disabled={pending} onClick={() => run(() => setFlyerStoresAction(null))}>
            Reset to grocery stores
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-[12px] text-bad">{error}</p>}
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
      <button type="button" className="h-8 px-2 text-[12px] font-semibold text-muted" onClick={() => setOpen(true)}>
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
        <input className={`${INPUT} h-9`} value={name} onChange={(e) => setName(e.target.value)} aria-label="Store name" />
        <button className={BTN_SMALL} disabled={pending}>
          Rename
        </button>
      </form>
      <label className="flex items-start gap-3 rounded-xl bg-chip px-3 py-2.5 text-[13px]">
        <input
          type="checkbox"
          className="mt-0.5 h-5 w-5 shrink-0 accent-[#1a1916]"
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
          <select className={`${INPUT} h-9`} value={into} onChange={(e) => setInto(e.target.value)} aria-label="Merge into">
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
          <button type="button" className="text-[12px] font-semibold text-bad" disabled={pending} onClick={() => run(() => deleteStoreAction(store.id))}>
            Delete store
          </button>
        ) : (
          <span />
        )}
        <button type="button" className="text-[12px] font-semibold text-muted" onClick={() => setOpen(false)}>
          Done
        </button>
      </div>
      {error && <Note tone="bad">{error}</Note>}
    </div>
  );
}

export function RestorePanel() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  async function restore(file: File) {
    if (!confirm(`Replace ALL items, prices, stores and the list with the backup "${file.name}"?`)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/backup/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: await file.text() });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Restore failed (${res.status})`);
      setMsg({ tone: "good", text: `Restored ${body.products} items, ${body.prices} prices, ${body.stores} stores and ${body.listItems} list items.` });
      router.refresh();
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 px-4 py-3">
      <label className={`block text-center text-[13px] font-semibold text-muted ${busy ? "opacity-50" : "cursor-pointer underline-offset-2 active:underline"}`}>
        {busy ? "Restoring…" : "Restore from a backup file…"}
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
      {msg && <Note tone={msg.tone}>{msg.text}</Note>}
    </div>
  );
}
