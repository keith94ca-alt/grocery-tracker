"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { EstimateCard, LastTripLink } from "@/components/TripCards";
import { AwayTag, BTN, Card, DealPhoto, Empty, Ends, LINK_BUTTON, PageHeader, Section, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { categoryOrder, guessCategory } from "@/core/categories";
import { formatDate } from "@/core/dates";
import { type ListOp, applyOps, newer, putBackOps } from "@/core/list-outbox";
import { cleanName, findByName } from "@/core/names";
import { type Amount, parseListEntry } from "@/core/quantity";
import { findLogo } from "@/core/store-icons";
import { formatDelta } from "@/core/verdict";
import type { ListRowView, ListView } from "@/server/list";
import { useSuggest } from "@/components/useSuggest";
import AmountStepper from "./AmountStepper";
import { listStore } from "./list-store";
import { outbox } from "./outbox-store";

const TOAST_MS = 6000;

function tempRow(id: number, name: string, amount: Amount | null): ListRowView {
  return { id, name, checked: false, productId: null, category: guessCategory(name), kind: null, baseline: null, latest: null, best: null, moreSpecials: 0, amount, suggested: null };
}

export default function ListClient({ initial }: { initial: ListView }) {
  const sync = useSyncExternalStore(listStore.subscribe, listStore.get, listStore.getServer);
  const ops = useSyncExternalStore(outbox.subscribe, outbox.get, outbox.getServer);
  const [text, setText] = useState("");
  const [toast, setToast] = useState<{ text: string; undo?: ListRowView[] } | null>(null);

  // What the screen shows: the newest server copy this phone has seen (the
  // page itself can be an older one kept for offline use) with the waiting
  // changes on top.
  const server = newer(initial, sync.view)!;
  const view = useMemo(() => ({ ...server, rows: applyOps(server.rows, ops, tempRow) }), [server, ops]);
  const message = toast ?? (sync.notice ? { text: sync.notice } : null);
  const addSuggest = useSuggest({ value: text, onChange: setText, options: view.products.map((p) => p.name), split: true });

  useEffect(() => {
    if (!toast && !sync.notice) return;
    const t = setTimeout(() => {
      setToast(null);
      listStore.clearNotice();
    }, TOAST_MS);
    return () => clearTimeout(t);
  }, [toast, sync.notice]);

  function add(e: FormEvent) {
    e.preventDefault();
    const known = (n: string) => !!findByName(view.products, n, { loose: true });
    // "milk, eggs, bread" is three things, unless it's an item that's really called that.
    const typed = cleanName(text);
    const names = known(typed) ? [typed] : text.split(/(?<!\d),|,(?!\d)|[;\n]/).map(cleanName).filter(Boolean);
    if (names.length === 0) return;
    const tooLong = names.find((n) => n.length > 100);
    if (tooLong) return setToast({ text: "That name is too long" });
    setText("");
    const there: string[] = [];
    const add: ListOp[] = [];
    for (const entry of names) {
      const { name, amount } = parseListEntry(entry, known);
      const existing = findByName(view.rows.filter((r) => !r.checked), name, { loose: true });
      if (!existing) add.push({ kind: "add", tempId: listStore.newTempId(), name, ...(amount ? { amount } : {}) });
      else if (amount) add.push({ kind: "amount", id: existing.id, amount });
      else there.push(existing.name);
    }
    if (there.length) setToast({ text: `${there.join(", ")} ${there.length === 1 ? "is" : "are"} already on the list` });
    if (add.length) listStore.queue(...add);
  }

  const toggle = (row: ListRowView) => listStore.queue({ kind: "check", id: row.id, checked: !row.checked });
  const setAmount = (row: ListRowView, amount: Amount) => listStore.queue({ kind: "amount", id: row.id, amount });
  const remove = (row: ListRowView) => {
    listStore.queue({ kind: "remove", id: row.id });
    setToast({ text: `${row.name} removed`, undo: [row] });
  };
  function clearDone() {
    const rows = view.rows.filter((r) => r.checked);
    listStore.queue({ kind: "clearDone", ids: rows.map((r) => r.id) });
    setToast({ text: `${rows.length} ticked item${rows.length === 1 ? "" : "s"} cleared without logging`, undo: rows });
  }
  function undo(rows: ListRowView[]) {
    setToast(null);
    listStore.queue(...putBackOps(rows, listStore.newTempId));
  }

  const toBuy = view.rows.filter((r) => !r.checked);
  const done = view.rows.filter((r) => r.checked);
  const groups = new Map<string, ListRowView[]>();
  for (const r of toBuy) groups.set(r.category, [...(groups.get(r.category) ?? []), r]);
  const categories = [...groups.keys()].sort((a, b) => categoryOrder(a) - categoryOrder(b));
  const { plan } = view;
  const hasPlan = plan.specials.length > 0 || plan.usual.length > 0;
  const logo = (store: string) => findLogo(view.logos, store);
  const deals = toBuy
    .filter((r) => r.best && r.productId && r.best.judgement.verdict === "good")
    .sort((a, b) => (a.best!.judgement.delta ?? 0) - (b.best!.judgement.delta ?? 0));
  const waiting = ops.length;

  return (
    <>
      <PageHeader eyebrow="Shared" title="Shopping list" right={<span className="pb-1 text-sm text-muted">{toBuy.length} to buy</span>} />

      {(sync.problem || sync.stuck.length > 0) && (
        <div role="status" className="mb-3 space-y-1.5 rounded-xl bg-mid-bg px-3 py-2 text-[13px] text-mid">
          {sync.problem && (
            <p>
              {sync.problem === "offline" ? "No signal. " : "Can't reach the app right now. "}
              {waiting > 0
                ? `${waiting} change${waiting === 1 ? " is" : "s are"} saved on this phone and will sync by ${waiting === 1 ? "itself" : "themselves"}.`
                : "Showing the list as it was last loaded; you can still tick things off."}
            </p>
          )}
          {sync.stuck.length > 0 && (
            <div>
              <p>Couldn&apos;t save: {sync.stuck.map(listStore.describe).join(", ")}.</p>
              <button type="button" className="mr-4 h-9 font-semibold underline" onClick={listStore.retryStuck}>
                Try again
              </button>
              <button type="button" className="h-9 font-semibold underline" onClick={listStore.discardStuck}>
                Forget it
              </button>
            </div>
          )}
        </div>
      )}

      <form onSubmit={add} className="sticky top-0 z-30 -mx-4 mb-4 bg-paper px-4 pt-1 pb-2">
        <div className="flex gap-2">
        <input
          {...addSuggest.input}
          placeholder="Add an item…"
          aria-label="Add an item"
          enterKeyHint="done"
          className="h-12 min-w-0 flex-1 rounded-xl border border-line bg-card px-4 text-[16px] outline-none placeholder:text-muted/70 focus:border-ink"
        />
        <button type="submit" className="h-12 rounded-xl bg-ink px-5 text-sm font-semibold text-white active:opacity-80">
          Add
        </button>
        </div>
        {addSuggest.list}
      </form>

      {view.rows.length === 0 && <Empty>The list is empty. Add what you need above.</Empty>}

      {view.rows.length > 0 && <EstimateCard estimate={view.estimate} logo={logo} waiting={waiting > 0} />}

      {deals.length > 0 && (
        <section className="mb-5" aria-label="Deals for your list">
          <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Deals for your list</h2>
          <div className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
            {deals.map((r) => (
              <Link
                key={r.id}
                href={`/items/${r.productId}`}
                className="w-[9.5rem] shrink-0 snap-start overflow-hidden rounded-2xl border border-line bg-card active:opacity-80"
              >
                <DealPhoto src={r.best!.imageUrl} className="h-28 w-full border-b border-line">
                  <span className="absolute top-2 left-2">
                    <VerdictPill verdict="good" delta={r.best!.judgement.delta} />
                  </span>
                </DealPhoto>
                <div className="px-2.5 pt-2 pb-2.5">
                  <p className="truncate text-[13px] font-semibold">{r.name}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                    <StoreIcon name={r.best!.storeName} logo={r.best!.storeLogo} size="xs" />
                    <span className="truncate">{r.best!.storeName}</span>
                  </p>
                  <p className="mt-1 truncate text-[12px]">
                    <UnitPrice price={r.best!.price} pref={view.unitPref} />
                  </p>
                  <p className="truncate text-[11px]">
                    <Ends validTo={r.best!.validTo} />
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {categories.map((cat) => (
        <Section key={cat} title={cat}>
          <Card>
            {groups.get(cat)!.map((row) => (
              <ListRow key={row.id} row={row} pref={view.unitPref} logo={logo} onToggle={toggle} onRemove={remove} onAmount={setAmount} />
            ))}
          </Card>
        </Section>
      ))}

      {done.length > 0 && (
        <Section
          title={`Bought · to log · ${done.length}`}
          aside={
            <button type="button" onClick={clearDone} className={LINK_BUTTON}>
              Clear
            </button>
          }
        >
          <Card>
            {done.map((row) => (
              <ToLogRow key={row.id} row={row} onToggle={toggle} onRemove={remove} />
            ))}
          </Card>
          <Link href="/log?receipt=1" className={`${BTN} mt-2 w-full`}>
            Log what we paid · {done.length}
          </Link>
          <p className="mt-1.5 text-center text-[11px] text-muted">Once you&apos;re home and unpacked. Logged items come off the list.</p>
        </Section>
      )}

      {hasPlan && (
        <Section title="Where to buy this week">
          <Card className="px-4 py-3">
            {plan.specials.map((s) => {
              // one end date for the store's specials: say it once
              const ends = new Set(s.items.map((i) => i.validTo?.slice(0, 10) ?? null));
              const shared = ends.size === 1 ? (s.items[0]?.validTo ?? null) : null;
              return (
              <div key={s.storeName} className="flex gap-3 py-1.5">
                <StoreIcon name={s.storeName} logo={logo(s.storeName)} size="md" />
                <p className="min-w-0 flex-1 text-[14px] leading-snug">
                  <span className="font-semibold">{s.storeName}</span>
                  <span className="text-muted"> · on special</span>
                  {shared && (
                    <span className="text-[12px]">
                      {" "}
                      · <Ends validTo={shared} />
                    </span>
                  )}
                  <br />
                  {s.items.map((i, n) => (
                    <span key={i.name}>
                      {n > 0 && ", "}
                      {i.name}
                      {i.delta !== null && <span className="font-semibold text-good"> {formatDelta(i.delta)}</span>}
                      {!shared && i.validTo && (
                        <span className="text-[12px]">
                          {" "}
                          (<Ends validTo={i.validTo} />)
                        </span>
                      )}
                    </span>
                  ))}
                </p>
              </div>
              );
            })}
            {plan.usual.map((s) => (
              <div key={s.storeName} className="flex gap-3 py-1.5">
                <StoreIcon name={s.storeName} logo={logo(s.storeName)} size="md" />
                <p className="min-w-0 flex-1 text-[14px] leading-snug">
                  <span className="font-semibold">{s.storeName}</span>
                  <span className="text-muted"> · usual price</span>
                  <br />
                  {s.items.map((i) => i.name).join(", ")}
                </p>
              </div>
            ))}
            {plan.unknown.length > 0 && (
              <p className="py-1 text-[13px] leading-snug text-muted">No price yet: {plan.unknown.join(", ")}</p>
            )}
          </Card>
        </Section>
      )}

      {view.lastTrip && <LastTripLink trip={view.lastTrip} />}

      <p className="mt-2 text-center text-[11px] text-muted">
        {view.flyers.fetching || view.flyers.searches === 0
          ? "Checking this week's flyers…"
          : `Specials: Flipp flyers for the week of ${formatDate(view.flyers.weekStart)}`}
        {view.flyers.failedSearches > 0 && ` · ${view.flyers.failedSearches} searches failed, retrying`}
      </p>

      {message && (
        <div role="status" className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-xl px-4">
          <div className="flex min-h-12 items-center gap-3 rounded-2xl bg-ink px-4 py-1 text-[14px] text-white shadow-lg">
            <span className="min-w-0 flex-1 py-2">{message.text}</span>
            {toast?.undo && (
              <button type="button" onClick={() => undo(toast.undo!)} className="h-11 shrink-0 px-2 font-bold text-tag">
                Undo
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

type LogoFor = (store: string) => string | null;

function ListRow({
  row,
  pref,
  logo,
  onToggle,
  onRemove,
  onAmount,
}: {
  row: ListRowView;
  pref: ListView["unitPref"];
  logo: LogoFor;
  onToggle: (r: ListRowView) => void;
  onRemove: (r: ListRowView) => void;
  onAmount: (r: ListRowView, a: Amount) => void;
}) {
  const name = <span className="line-clamp-2 min-w-0 font-semibold leading-snug [overflow-wrap:anywhere]">{row.name}</span>;
  return (
    <div className="flex items-start gap-1 border-line py-1.5 pr-1 pl-2 [&:not(:first-child)]:border-t">
      <button type="button" onClick={() => onToggle(row)} aria-label={`Tick off ${row.name}`} aria-pressed={false} className="flex h-11 w-11 shrink-0 items-center justify-center">
        <span className="h-6 w-6 rounded-full border-2 border-[#8c8578]" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex min-h-11 items-center gap-1">
          {row.productId ? (
            <Link href={`/items/${row.productId}`} className="flex min-h-11 min-w-0 flex-1 items-center">
              {name}
            </Link>
          ) : (
            <span className="min-w-0 flex-1">{name}</span>
          )}
          <AmountStepper row={row} pref={pref} onChange={(a) => onAmount(row, a)} />
          <button type="button" onClick={() => onRemove(row)} aria-label={`Remove ${row.name}`} className="ml-1 flex h-11 w-9 shrink-0 items-center justify-center text-muted/60 active:text-ink">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="-mt-1 flex items-center gap-2 pr-2.5 pb-1">
          <p className="min-w-0 flex-1 text-[12px] text-muted">
            <Subline row={row} pref={pref} logo={logo} />
          </p>
          {row.best && !usualIsBetter(row) && <VerdictPill verdict={row.best.judgement.verdict} delta={row.best.judgement.delta} />}
        </div>
      </div>
    </div>
  );
}

/** A special that costs more than we usually pay isn't worth showing on the list. */
const usualIsBetter = (row: ListRowView) => row.best?.judgement.verdict === "skip" && row.baseline !== null;

function Subline({ row, pref, logo }: { row: ListRowView; pref: ListView["unitPref"]; logo: LogoFor }) {
  if (row.best && !usualIsBetter(row)) {
    return (
      <PriceLine store={row.best.storeName} logo={row.best.storeLogo} price={<UnitPrice price={row.best.price} pref={pref} />}>
        <Ends validTo={row.best.validTo} />
        {row.moreSpecials > 0 && ` · +${row.moreSpecials} more`}
      </PriceLine>
    );
  }
  if (row.baseline) {
    return <PriceLine store={row.baseline.storeName} logo={logo(row.baseline.storeName)} label="usual" price={<UnitPrice price={row.baseline} pref={pref} />} />;
  }
  if (row.latest) {
    return (
      <PriceLine store={row.latest.storeName} logo={logo(row.latest.storeName)} label="paid" price={<UnitPrice price={row.latest} pref={pref} />}>
        {!row.latest.local && <AwayTag />}
      </PriceLine>
    );
  }
  return <>{row.id < 0 ? "Waiting to sync…" : "No price yet"}</>;
}

/** Store and price on one line. When it's tight the store name gives way, never the price or its unit. */
function PriceLine({ store, logo, label, price, children }: { store: string; logo: string | null; label?: string; price: React.ReactNode; children?: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1 overflow-hidden">
      <StoreIcon name={store} logo={logo} size="xs" />
      <span className="min-w-0 truncate">{store}</span>
      <span className="shrink-0">
        {label && <span>· {label} </span>}
        {price}
      </span>
      {children && <span className="min-w-0 shrink-[99] truncate">{children}</span>}
    </span>
  );
}

function ToLogRow({ row, onToggle, onRemove }: { row: ListRowView; onToggle: (r: ListRowView) => void; onRemove: (r: ListRowView) => void }) {
  return (
    <div className="flex min-h-14 items-center gap-2 border-line py-2 pr-2 pl-2 [&:not(:first-child)]:border-t">
      <button
        type="button"
        onClick={() => onToggle(row)}
        aria-label={`Untick ${row.name}`}
        aria-pressed
        className="flex h-11 w-11 shrink-0 items-center justify-center"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3} aria-hidden>
            <path d="M5 12l5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
      <p className="min-w-0 flex-1 truncate font-semibold">{row.name}</p>
      {row.id > 0 && (
        <Link href={`/log?list=${row.id}`} className="inline-flex h-8 shrink-0 items-center rounded-full bg-chip px-3 text-[12px] font-semibold active:opacity-70">
          Log
        </Link>
      )}
      <button
        type="button"
        onClick={() => onRemove(row)}
        aria-label={`Remove ${row.name}`}
        className="flex h-11 w-9 shrink-0 items-center justify-center text-muted/60 active:text-ink"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  );
}
