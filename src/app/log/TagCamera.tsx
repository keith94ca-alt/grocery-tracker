"use client";

import { useRef, useState } from "react";
import type { TagResult } from "@/core/tag";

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

/** "Scan the label": take a photo, or pick one already taken, and the form gets filled in from it. */
export default function TagCamera({ storeName, onRead }: { storeName: string; onRead: (r: Extract<TagResult, { ok: true }>) => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function read(file: File) {
    setBusy(true);
    setError(null);
    try {
      const image = await shrink(file).catch(() => {
        throw new NotAnImage();
      });
      const res = await fetch("/api/tag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image, mediaType: "image/jpeg", storeName }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const r = (await res.json().catch(() => null)) as (TagResult & { error?: string }) | null;
      if (!res.ok || !r) throw new Error(r?.error ?? "The label reader had a problem. Type it in instead.");
      if (!r.ok) throw new Error(r.error);
      onRead(r);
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

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void read(f);
  };
  const button = "flex h-[3.25rem] items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/40 bg-paper text-[15px] font-bold text-brand active:bg-chip disabled:opacity-60";

  return (
    <div>
      <p className="mb-1.5 text-[14px] font-bold">{busy ? "Reading the label…" : "Fill this in from the price label (meat, deli)"}</p>
      <div className="grid grid-cols-[3fr_2fr] gap-2">
        <button type="button" disabled={busy} onClick={() => camera.current?.click()} className={button}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          {busy ? "Reading…" : "Take a photo"}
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
    </div>
  );
}
