"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { findBarcodeAction, linkBarcodeAction } from "@/app/actions";
import { formatCode, productCode } from "@/core/barcode";
import { preloadScanner } from "./LiveScanner";
import { BTN, BTN_SECONDARY, INPUT, LABEL } from "./ui";
import { useSuggest } from "./useSuggest";

const LiveScanner = dynamic(() => import("./LiveScanner"), { ssr: false });

/** Where a scanned product opens: its page, at "Check a shelf price", price box ready. */
export const checkUrl = (productId: number) => `/items/${productId}?check=1`;

/**
 * Scan a product's barcode on the shelf. Known: straight to the item's price
 * check. New: say which item it is once (pick one or type a new name), and
 * it's remembered.
 */
export default function ProductScan({ names, className = "" }: { names: string[]; className?: string }) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);

  useEffect(() => preloadScanner(), []);

  const found = (text: string, format: string) =>
    start(async () => {
      setError(null);
      const r = await findBarcodeAction(text, format).catch(() => null);
      if (!r) return setError("No signal: the barcode can't be looked up. Try again in a moment.");
      if (!r.ok) return setError(r.error);
      if (r.data.product) router.push(checkUrl(r.data.product.id));
      else setFresh(r.data.code);
    });

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setError(null);
          setScanning(true);
        }}
        aria-label="Scan a product barcode"
        className={`flex h-[3.25rem] w-[3.25rem] shrink-0 items-center justify-center rounded-2xl bg-tag text-ink transition-transform active:scale-95 disabled:opacity-60 ${className}`}
      >
        {busy ? (
          <span className="h-5 w-5 animate-spin rounded-full border-[3px] border-ink/30 border-t-ink" />
        ) : (
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
            <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M17 8v8" />
          </svg>
        )}
      </button>
      {error && (
        <p role="alert" className="absolute inset-x-0 top-full mt-2 rounded-2xl bg-bad-bg px-4 py-2.5 text-[14px] font-semibold text-bad">
          {error}
        </p>
      )}
      {scanning && (
        <LiveScanner
          hint="Point at the barcode on the package"
          accept={(text, price, format) =>
            price ? "That's a store price label (meat, deli). Scan those on Log a price." : productCode(text, format) ? "done" : "That barcode isn't a product code. Try the one on the package."
          }
          onHit={(hit) => {
            setScanning(false);
            found(hit.text, hit.format);
          }}
          onClose={() => setScanning(false)}
        />
      )}
      {fresh && <NameBarcode code={fresh} names={names} onClose={() => setFresh(null)} />}
    </>
  );
}

/** A barcode nobody has named: which item is it? */
function NameBarcode({ code, names, onClose }: { code: string; names: string[]; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [touched, setTouched] = useState(false);
  const [hint, setHint] = useState<{ name: string | null; size: string | null } | "looking" | null>("looking");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const suggest = useSuggest({ value: name, onChange: (v) => (setName(v), setTouched(true)), options: names });

  // A name from Open Food Facts, if it answers quickly. Nothing waits for it.
  useEffect(() => {
    let live = true;
    fetch(`/api/barcode-name?code=${code}`, { signal: AbortSignal.timeout(4000) })
      .then((r) => r.json())
      .then((j: { name: string | null; size: string | null }) => live && setHint(j.name ? j : null))
      .catch(() => live && setHint(null));
    return () => {
      live = false;
    };
  }, [code]);

  const save = () =>
    start(async () => {
      setError(null);
      const r = await linkBarcodeAction(code, name).catch(() => null);
      if (!r) return setError("No signal: not saved. Try again in a moment.");
      if (!r.ok) return setError(r.error);
      router.push(checkUrl(r.data.productId));
    });

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end bg-ink/50" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label="New barcode"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save();
        }}
        className="animate-rise mx-auto w-full max-w-xl rounded-t-[26px] bg-card p-5 pb-[max(env(safe-area-inset-bottom),20px)] shadow-lift"
      >
        <p className="text-[14px] font-semibold text-muted">New barcode · {formatCode(code)}</p>
        <h2 className="display mt-1 text-[24px] leading-tight">Which item is this?</h2>
        <p className="mt-1 text-[14px] leading-snug text-muted">Pick one you already have, or type a new name. Next time this barcode opens it straight away.</p>
        <label className="mt-4 block">
          <span className={LABEL}>Item</span>
          <input {...suggest.input} autoFocus placeholder="e.g. Peanut butter" aria-label="Item for this barcode" enterKeyHint="done" className={INPUT} />
        </label>
        {suggest.list}
        {hint === "looking" ? (
          <p className="mt-2 text-[13px] text-muted">Looking the barcode up…</p>
        ) : (
          hint?.name &&
          !touched && (
            <button
              type="button"
              onClick={() => setName(hint.name!)}
              className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-xl bg-chip px-3 text-left text-[14px] active:opacity-70"
            >
              <span className="text-muted">Use</span>
              <b className="min-w-0 flex-1 truncate">{hint.name}</b>
              {hint.size && <span className="shrink-0 text-muted">{hint.size}</span>}
            </button>
          )
        )}
        {error && <p className="mt-2 text-[14px] font-semibold text-bad">{error}</p>}
        <div className="mt-4 grid grid-cols-[2fr_3fr] gap-2.5">
          <button type="button" onClick={onClose} className={BTN_SECONDARY}>
            Cancel
          </button>
          <button type="submit" disabled={!name.trim() || busy} className={BTN}>
            {busy ? "Saving…" : "Save and check price"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
