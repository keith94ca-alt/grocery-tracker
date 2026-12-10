"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addToListAction } from "@/app/actions";
import { refreshFlyersAction } from "@/app/settings/actions";
import { BTN_SMALL } from "@/components/ui";

export function AddButton({ name, onList }: { name: string; onList: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [added, setAdded] = useState(onList);
  if (added) return <span className="text-[11px] font-semibold text-muted">✓ on list</span>;
  return (
    <button
      type="button"
      className={BTN_SMALL}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await addToListAction(name);
          if (r.ok) {
            setAdded(true);
            router.refresh();
          }
        })
      }
    >
      + List
    </button>
  );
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
        className="text-[12px] font-semibold text-muted underline-offset-2 active:underline disabled:opacity-50"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMsg(null);
            const r = await refreshFlyersAction(true);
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
