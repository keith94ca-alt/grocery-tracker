"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface Report {
  products: number;
  prices: number;
  stores: number;
  listItems: number;
  skipped: { what: string; why: string }[];
  notes: string[];
  source: string;
}

export default function ImportPanel({ hasData }: { hasData: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  async function run(replace: boolean) {
    if (replace && !confirm("Replace everything in v2 with a fresh copy of the v1 data? Settings are kept.")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/import/v1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replace }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Import failed (${res.status})`);
      setReport(body);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 py-4">
      <p className="text-[13px] leading-snug text-muted">
        Copies items, prices you paid, stores and the shopping list from the v1 app. v1&apos;s data is only read,
        never changed.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => run(hasData)}
        className="mt-3 h-11 w-full rounded-xl bg-ink text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Importing…" : hasData ? "Replace with v1 data" : "Import from v1"}
      </button>
      {error && <p className="mt-3 rounded-xl bg-bad-bg px-3 py-2 text-[13px] text-bad">{error}</p>}
      {report && (
        <div className="mt-3 space-y-2 text-[13px]">
          <p className="rounded-xl bg-good-bg px-3 py-2 text-good">
            Imported {report.products} items, {report.prices} prices, {report.stores} stores and {report.listItems} list
            items.
          </p>
          {report.notes.map((n) => (
            <p key={n} className="text-muted">{n}</p>
          ))}
          {report.skipped.length > 0 && (
            <details className="text-muted">
              <summary className="cursor-pointer">Skipped {report.skipped.length}</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {report.skipped.map((s, i) => (
                  <li key={i}>
                    {s.what}: {s.why}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
