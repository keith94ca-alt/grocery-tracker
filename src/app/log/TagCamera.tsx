"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { type ScanHit, preloadScanner } from "@/components/LiveScanner";
import { productCode } from "@/core/barcode";
import type { TagResult } from "@/core/tag";

// The camera screen (and the barcode reader behind it) only loads when it's opened.
const LiveScanner = dynamic(() => import("@/components/LiveScanner"), { ssr: false });

/** Long edge sent: small print and barcode bars need the detail. */
const MAX_EDGE = 2400;
const TIMEOUT_MS = 70_000;

async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.9).split(",")[1]!;
}

class NotAnImage extends Error {}

/** "Scan the label": scan the barcode live, take a photo, or pick one already taken, and the form gets filled in. */
export default function TagCamera({
  storeName,
  onRead,
  onProduct,
}: {
  storeName: string;
  onRead: (r: Extract<TagResult, { ok: true }>) => void;
  /** a package's own barcode was scanned (not a price label) */
  onProduct?: (text: string, format: string) => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => preloadScanner(), []);

  async function send(image: string, scanned?: ScanHit) {
    const res = await fetch("/api/tag", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image, mediaType: "image/jpeg", storeName, ...(scanned ? { barcode: scanned.text, orientation: scanned.orientation } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const r = (await res.json().catch(() => null)) as (TagResult & { error?: string }) | null;
    if (!res.ok || !r) throw new Error(r?.error ?? "The label reader had a problem. Type it in instead.");
    if (!r.ok) throw new Error(r.error);
    onRead(r);
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof NotAnImage
          ? "Can't open that file as a photo. Try a JPEG or PNG (on an iPhone, a screenshot of the photo works)."
          : e instanceof TypeError || (e instanceof DOMException && e.name !== "TimeoutError")
            ? "No signal, so the label can't be read. Type it in instead."
            : e instanceof DOMException
              ? "That took too long. Try again, or type it in."
              : e instanceof Error
                ? e.message
                : String(e),
      );
    } finally {
      setBusy(false);
    }
  }

  const read = (file: File) =>
    run(async () => {
      const image = await shrink(file).catch(() => {
        throw new NotAnImage();
      });
      await send(image);
    });

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void read(f);
  };
  const button = "flex h-[3.25rem] items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/40 bg-paper text-[15px] font-bold text-brand active:bg-chip disabled:opacity-60";

  return (
    <div>
      <p className="mb-1.5 text-[14px] font-bold">{busy ? "Reading the label…" : "Fill this in from a barcode (price label or package)"}</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setError(null);
          setScanning(true);
        }}
        className="mb-2 flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-brand text-[17px] font-bold text-white shadow-card transition-transform active:scale-[0.98] disabled:opacity-60"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M17 8v8" />
        </svg>
        {busy ? "Reading…" : "Scan the barcode"}
      </button>
      <div className="grid grid-cols-[3fr_2fr] gap-2">
        <button type="button" disabled={busy} onClick={() => camera.current?.click()} className={button}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          Take a photo
        </button>
        <button type="button" disabled={busy} onClick={() => gallery.current?.click()} className={button}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="4" y="5" width="16" height="14" rx="2" />
            <path d="m4 16 5-5 4 4 2-2 5 5" />
          </svg>
          Upload
        </button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Photo of the price label" onChange={pick} />
      {/* no capture attribute: the phone offers its gallery and files */}
      <input ref={gallery} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Upload a photo of the price label" onChange={pick} />
      {error && <p className="mt-1.5 text-[14px] font-semibold text-bad">{error}</p>}
      {scanning && (
        <LiveScanner
          hint="Fill the box with the barcode: the price label, or the package"
          accept={(text, price, format) => (price || (onProduct && productCode(text, format)) ? "done" : "That barcode can't be used. Try the price label or the package's barcode.")}
          onHit={(hit) => {
            setScanning(false);
            if (hit.price) void run(() => send(hit.frame.split(",")[1]!, hit));
            else onProduct?.(hit.text, hit.format);
          }}
          onClose={(why) => {
            setScanning(false);
            if (why === "photo") camera.current?.click();
          }}
        />
      )}
    </div>
  );
}
