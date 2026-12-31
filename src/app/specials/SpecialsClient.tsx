"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { callAction } from "@/app/call-action";
import { addToListAction } from "@/app/actions";
import { refreshFlyersAction } from "@/app/settings/actions";
import { BAR_BUTTON, BAR_INPUT, BTN_SMALL, LINK_BUTTON, BRAND_BAR } from "@/components/ui";

export function AddButton({ name, onList }: { name: string; onList: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [added, setAdded] = useState(onList);
  const [failed, setFailed] = useState(false);
  if (added) return <span className="inline-flex h-9 items-center text-[13px] font-bold whitespace-nowrap text-muted">✓ on list</span>;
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
      className={`${BRAND_BAR} flex gap-2`}
    >
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find any item…"
        aria-label="Search this week's flyers"
        enterKeyHint="search"
        autoComplete="off"
        className={BAR_INPUT}
      />
      <button type="submit" disabled={pending} className={BAR_BUTTON}>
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
      {msg && <span className="text-[13px] text-muted">{msg}</span>}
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
