"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { callAction } from "@/app/call-action";
import { addToListAction } from "@/app/actions";
import { refreshFlyersAction } from "@/app/settings/actions";
import { BTN_SMALL, LINK_BUTTON } from "@/components/ui";

export function AddButton({ name, onList }: { name: string; onList: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [added, setAdded] = useState(onList);
  const [failed, setFailed] = useState(false);
  if (added) return <span className="text-[11px] font-semibold text-muted">✓ on list</span>;
  return (
    <button
      type="button"
      className={BTN_SMALL}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await callAction(() => addToListAction(name));
          setFailed(!r.ok);
          if (r.ok) {
            setAdded(true);
            router.refresh();
          }
        })
      }
    >
      {failed ? "Not added. Retry" : "+ List"}
    </button>
  );
}

export function SearchBox({ initial }: { initial: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const t = q.trim();
        start(() => router.push(t ? `/specials?q=${encodeURIComponent(t)}` : "/specials"));
      }}
      className="sticky top-0 z-30 -mx-4 mb-4 flex gap-2 bg-paper px-4 pt-1 pb-2"
    >
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Any item: compare stores, check a price"
        aria-label="Search this week's flyers"
        enterKeyHint="search"
        autoComplete="off"
        className="h-12 min-w-0 flex-1 rounded-xl border border-line bg-card px-4 text-[16px] outline-none placeholder:text-muted/70 focus:border-ink"
      />
      <button type="submit" disabled={pending} className="h-12 min-w-20 rounded-xl bg-ink px-4 text-sm font-semibold text-white active:opacity-80 disabled:opacity-60">
        {pending ? "…" : "Search"}
      </button>
    </form>
  );
}

/** While flyers are being fetched, look again every few seconds. */
export function WhileFetching() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}

export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {msg && <span className="text-[11px] text-muted">{msg}</span>}
      <button
        type="button"
        className={LINK_BUTTON}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMsg(null);
            const r = await callAction(() => refreshFlyersAction(true));
            setMsg(r.ok ? `${r.data.items} items` : r.error);
            router.refresh();
          })
        }
      >
        {pending ? "Refreshing…" : "Refresh"}
      </button>
    </span>
  );
}
