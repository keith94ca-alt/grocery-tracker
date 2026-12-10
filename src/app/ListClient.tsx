"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { AwayTag, Card, DealPhoto, Empty, PageHeader, Section, StoreIcon, UnitPrice, VerdictPill } from "@/components/ui";
import { categoryOrder, guessCategory } from "@/core/categories";
import { findLogo } from "@/core/store-icons";
import { formatDate } from "@/core/dates";
import { formatDelta } from "@/core/verdict";
import type { ListRowView, ListView } from "@/server/list";

const POLL_MS = 15_000;
const JSON_HEADERS = { "Content-Type": "application/json" };

interface Toast {
  text: string;
  href?: string;
  action?: string;
}

export default function ListClient({ initial }: { initial: ListView }) {
  const [view, setView] = useState(initial);
  const [text, setText] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const [offline, setOffline] = useState(false);
  const pending = useRef(0);

  // Both phones see each other's changes: refresh on open and every 15 s while visible.
  const refresh = useCallback(async () => {
    if (pending.current > 0) return;
    try {
      const res = await fetch("/api/list", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const next = (await res.json()) as ListView;
      if (pending.current === 0) setView(next);
      setOffline(false);
    } catch {
      setOffline(!navigator.onLine);
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = setInterval(tick, POLL_MS);
    const goOffline = () => setOffline(true);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", tick);
    window.addEventListener("offline", goOffline);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", tick);
      window.removeEventListener("offline", goOffline);
    };
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.href ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  async function mutate(optimistic: (v: ListView) => ListView, request: () => Promise<Response>, onOk?: () => void) {
    const before = view;
    setView(optimistic(view));
    pending.current++;
    try {
      const res = await request();
      const body = (await res.json().catch(() => ({}))) as { view?: ListView; error?: string };
      if (!res.ok || !body.view) throw new Error(body.error ?? "Couldn't save");
      setView(body.view);
      onOk?.();
    } catch (e) {
      setView(before);
      const msg = e instanceof TypeError ? "No connection. Try again when you have signal." : e instanceof Error ? e.message : "Couldn't save";
      setToast({ text: msg });
    } finally {
      pending.current--;
    }
  }

  function add(e: FormEvent) {
    e.preventDefault();
    const name = text.trim().replace(/\s+/g, " ");
    if (!name) return;
    setText("");
    const existing = view.rows.find((r) => !r.checked && r.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setToast({ text: `${existing.name} is already on the list` });
      return;
    }
    const temp: ListRowView = {
      id: -Date.now(),
      name,
      checked: false,
      productId: null,
      category: guessCategory(name),
      kind: null,
      baseline: null,
      latest: null,
      best: null,
      moreSpecials: 0,
    };
    void mutate(
      (v) => ({ ...v, rows: [...v.rows, temp] }),
      () => fetch("/api/list", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ name }) }),
    );
  }

  function toggle(row: ListRowView) {
    if (row.id < 0) return;
    const checked = !row.checked;
    void mutate(
      (v) => ({ ...v, rows: v.rows.map((r) => (r.id === row.id ? { ...r, checked } : r)) }),
      () => fetch(`/api/list/${row.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ checked }) }),
      () => {
        if (checked && row.productId) {
          setToast({ text: `Got ${row.name}`, action: "Log what you paid", href: `/log?product=${row.productId}&list=${row.id}` });
        }
      },
    );
  }

  function remove(row: ListRowView) {
    if (row.id < 0) return;
    void mutate(
      (v) => ({ ...v, rows: v.rows.filter((r) => r.id !== row.id) }),
      () => fetch(`/api/list/${row.id}`, { method: "DELETE" }),
    );
  }

  function clearDone() {
    void mutate(
      (v) => ({ ...v, rows: v.rows.filter((r) => !r.checked) }),
      () => fetch("/api/list", { method: "DELETE" }),
    );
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

  return (
    <>
      <PageHeader eyebrow="Shared list" title="Our list" right={<span className="pb-1 text-sm text-muted">{toBuy.length} to buy</span>} />

      {offline && <p className="mb-3 rounded-xl bg-mid-bg px-3 py-2 text-[13px] text-mid">Offline. Showing the list as it was last loaded.</p>}

      <form onSubmit={add} className="sticky top-0 z-30 -mx-4 mb-4 flex gap-2 bg-paper px-4 pt-1 pb-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          list="known-items"
          placeholder="Add an item…"
          aria-label="Add an item"
          autoComplete="off"
          enterKeyHint="done"
          className="h-12 min-w-0 flex-1 rounded-xl border border-line bg-card px-4 text-[16px] outline-none placeholder:text-muted/70 focus:border-ink"
        />
        <datalist id="known-items">
          {view.products.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
        <button type="submit" className="h-12 rounded-xl bg-ink px-5 text-sm font-semibold text-white active:opacity-80">
          Add
        </button>
      </form>

      {view.rows.length === 0 && <Empty>The list is empty. Add what you need above.</Empty>}

      {deals.length > 0 && (
        <section className="mb-5" aria-label="Deals for your list">
          <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Deals for your list</h2>
          <div className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
              <ListRow key={row.id} row={row} pref={view.unitPref} logo={logo} onToggle={toggle} onRemove={remove} />
            ))}
          </Card>
        </Section>
      ))}

      {hasPlan && (
        <Section title="Where to buy this week">
          <Card className="px-4 py-3">
            {plan.specials.map((s) => (
              <div key={s.storeName} className="flex gap-3 py-1.5">
                <StoreIcon name={s.storeName} logo={logo(s.storeName)} size="md" />
                <p className="min-w-0 flex-1 text-[14px] leading-snug">
                  <span className="font-semibold">{s.storeName}</span>
                  <span className="text-muted"> · on special</span>
                  <br />
                  {s.items.map((i, n) => (
                    <span key={i.name}>
                      {n > 0 && ", "}
                      {i.name}
                      {i.delta !== null && <span className="font-semibold text-good"> {formatDelta(i.delta)}</span>}
                    </span>
                  ))}
                </p>
              </div>
            ))}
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

      {done.length > 0 && (
        <Section
          title={`Got it · ${done.length}`}
          aside={
            <button type="button" onClick={clearDone} className="text-[12px] font-semibold text-muted underline-offset-2 active:underline">
              Clear
            </button>
          }
        >
          <Card>
            {done.map((row) => (
              <ListRow key={row.id} row={row} pref={view.unitPref} logo={logo} onToggle={toggle} onRemove={remove} />
            ))}
          </Card>
        </Section>
      )}

      <p className="mt-2 text-center text-[11px] text-muted">
        {view.flyers.searches === 0
          ? "Checking this week's flyers…"
          : `Specials: Flipp flyers for the week of ${formatDate(view.flyers.weekStart)}`}
        {view.flyers.failedSearches > 0 && ` · ${view.flyers.failedSearches} searches failed, retrying`}
      </p>

      {toast && (
        <div role="status" className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-xl px-4">
          <div className="flex items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-[14px] text-white shadow-lg">
            <span className="min-w-0 flex-1 truncate">{toast.text}</span>
            {toast.href && (
              <Link href={toast.href} className="shrink-0 rounded-lg bg-tag px-3 py-1.5 text-[13px] font-semibold text-ink">
                {toast.action}
              </Link>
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
}: {
  row: ListRowView;
  pref: ListView["unitPref"];
  logo: LogoFor;
  onToggle: (r: ListRowView) => void;
  onRemove: (r: ListRowView) => void;
}) {
  const saving = row.id < 0;
  return (
    <div className={`flex min-h-14 items-center gap-2 border-line py-2 pr-2 pl-2 [&:not(:first-child)]:border-t ${saving ? "opacity-60" : ""}`}>
      <button
        type="button"
        onClick={() => onToggle(row)}
        disabled={saving}
        aria-label={row.checked ? `Untick ${row.name}` : `Tick off ${row.name}`}
        aria-pressed={row.checked}
        className="flex h-11 w-11 shrink-0 items-center justify-center"
      >
        {row.checked ? (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3} aria-hidden>
              <path d="M5 12l5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        ) : (
          <span className="h-6 w-6 rounded-full border-2 border-[#cfc8bb]" />
        )}
      </button>
      <Link href={row.productId ? `/items/${row.productId}` : "/"} className="min-w-0 flex-1 py-1" aria-disabled={!row.productId}>
        <p className={`truncate font-semibold ${row.checked ? "text-muted line-through" : ""}`}>{row.name}</p>
        {!row.checked && (
          <p className="truncate text-[12px] text-muted">
            <Subline row={row} pref={pref} logo={logo} />
          </p>
        )}
      </Link>
      {!row.checked && row.best && <VerdictPill verdict={row.best.judgement.verdict} delta={row.best.judgement.delta} />}
      <button
        type="button"
        onClick={() => onRemove(row)}
        disabled={saving}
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

function Subline({ row, pref, logo }: { row: ListRowView; pref: ListView["unitPref"]; logo: LogoFor }) {
  if (row.best) {
    return (
      <>
        <StoreIcon name={row.best.storeName} logo={row.best.storeLogo} size="xs" className="mr-1 -mt-0.5" />
        {row.best.storeName} <UnitPrice price={row.best.price} pref={pref} />
        {row.moreSpecials > 0 && ` · +${row.moreSpecials} more`}
      </>
    );
  }
  if (row.baseline) {
    return (
      <>
        <StoreIcon name={row.baseline.storeName} logo={logo(row.baseline.storeName)} size="xs" className="mr-1 -mt-0.5" />
        Usual <UnitPrice price={row.baseline} pref={pref} /> · {row.baseline.storeName}
      </>
    );
  }
  if (row.latest) {
    return (
      <>
        <StoreIcon name={row.latest.storeName} logo={logo(row.latest.storeName)} size="xs" className="mr-1 -mt-0.5" />
        Paid <UnitPrice price={row.latest} pref={pref} /> · {row.latest.storeName}
        {!row.latest.local && <AwayTag />}
      </>
    );
  }
  return <>{row.id < 0 ? "Adding…" : "No price yet"}</>;
}
