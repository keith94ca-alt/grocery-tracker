"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { parsePriceBarcode } from "@/core/label-read";
import { BARCODE_FORMATS, ZXING_WASM_PATH } from "@/core/zxing";

export interface ScanHit {
  /** the barcode's digits */
  text: string;
  /** an in-store price barcode (weighed meat, deli) rather than a product's own code */
  price: boolean;
  /** the video frame it was read from, as a JPEG data URL */
  frame: string;
  /** which way round the barcode was: 0, 90, 180 or 270 */
  orientation: number;
  /** what kind of barcode: "UPC-A", "UPC-E", "EAN-13", "EAN-8" */
  format: string;
}

/** Long edge of the frame handed on for reading the text: same as a photo. */
const FRAME_EDGE = 2400;
/** Look at a frame this often; a frame is skipped while the last one is still being read. */
const TICK_MS = 110;

/** Frames looked at and barcodes found, for tests and troubleshooting (window.__scanStats). */
const stats = { frames: 0, reads: 0 };
if (typeof window !== "undefined") (window as unknown as { __scanStats: typeof stats }).__scanStats = stats;

type Reader = typeof import("zxing-wasm/reader");
let reader: Promise<Reader> | null = null;
function loadReader(): Promise<Reader> {
  reader ??= import("zxing-wasm/reader").then((z) => {
    z.prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => (p.endsWith(".wasm") ? ZXING_WASM_PATH : prefix + p) } });
    return z;
  });
  reader.catch(() => (reader = null));
  return reader;
}

/** Fetch the reader while the page is idle, so the first scan in a store with no signal still works. */
export function preloadScanner() {
  const go = () => {
    void loadReader();
    fetch(ZXING_WASM_PATH).catch(() => {});
  };
  if ("requestIdleCallback" in window) window.requestIdleCallback(go, { timeout: 5000 });
  else setTimeout(go, 2000);
}

/**
 * Full-screen camera that reads barcodes frame by frame. It looks at the box
 * in the middle (turned a few degrees each way, like squaring the phone up)
 * and now and then the whole picture, so a label at an angle still reads as
 * you move. Closes with the phone's back button.
 *
 * `accept` decides what to do with a code: "done" closes with it, or a
 * message to show while it keeps looking.
 */
/** Every way out (close, a read, the back button) goes through history.back() once, removing the extra entry. */
function leave(closing: React.RefObject<boolean>, exit: React.RefObject<(() => void) | null>, then: () => void) {
  if (closing.current) return;
  closing.current = true;
  exit.current = then;
  history.back();
}

export default function LiveScanner({
  onHit,
  onClose,
  accept,
  hint = "Fill the box with the barcode",
}: {
  onHit: (hit: ScanHit) => void;
  onClose: (why?: "photo") => void;
  accept: (text: string, price: boolean, format: string) => "done" | string;
  hint?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"starting" | "looking" | "slow" | "error">("starting");
  const [message, setMessage] = useState<string | null>(null);
  const [torch, setTorch] = useState<boolean | null>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const closing = useRef(false);
  const done = useRef(false);
  /** what to do once the extra history entry is gone */
  const exit = useRef<(() => void) | null>(null);
  // the callbacks change on every render; the loop reads the latest ones
  const latest = useRef({ onHit, onClose, accept });
  useEffect(() => {
    latest.current = { onHit, onClose, accept };
  });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

    // An extra history entry so Android's back button closes the camera, not the page.
    history.pushState(history.state, "", location.href);
    const onPop = () => {
      closing.current = true;
      (exit.current ?? (() => latest.current.onClose()))();
    };
    window.addEventListener("popstate", onPop);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const slowTimer = setTimeout(() => setStatus((s) => (s === "looking" ? "slow" : s)), 7000);

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("no camera API"), { name: "NotSupportedError" });
        const constraints = { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } };
        // A camera just released by another app can say "not found" or "busy" for a moment: try once more.
        const open = () =>
          navigator.mediaDevices.getUserMedia(constraints).catch(async (e: unknown) => {
            if (!(e instanceof Error) || !["NotFoundError", "NotReadableError", "AbortError"].includes(e.name)) throw e;
            await new Promise((r) => setTimeout(r, 700));
            return navigator.mediaDevices.getUserMedia(constraints);
          });
        const [s, z] = await Promise.all([open(), loadReader()]);
        stream = s;
        if (stopped) return;
        const v = video.current!;
        v.srcObject = s;
        await v.play();
        const t = s.getVideoTracks()[0] ?? null;
        track.current = t;
        const caps = (t?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
        if (caps.torch) setTorch(false);
        setStatus("looking");

        let n = 0;
        const tick = async () => {
          if (stopped || done.current) return;
          const w = v.videoWidth;
          const h = v.videoHeight;
          if (w && h) {
            // Mostly the box (with a margin, it's only a guide), now and then everything the camera sees.
            const view = n % 4 === 3 ? { sx: 0, sy: 0, sw: w, sh: h } : boxInVideo(v, boxRef.current, 0.35);
            const angle = [0, 6, -6, 0][n % 4]!;
            const scale = Math.min(1, 1280 / view.sw);
            canvas.width = Math.round(view.sw * scale);
            canvas.height = Math.round(view.sh * scale);
            ctx.save();
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.translate(canvas.width / 2, canvas.height / 2);
            ctx.rotate((angle * Math.PI) / 180);
            ctx.drawImage(v, view.sx, view.sy, view.sw, view.sh, -canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
            ctx.restore();
            n++;
            try {
              const found = await z.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
                formats: [...BARCODE_FORMATS],
                tryHarder: true,
                tryRotate: true,
                maxNumberOfSymbols: 1,
              });
              const r = found.find((x) => x.isValid);
              stats.frames++;
              if (r) stats.reads++;
              if (r && !stopped && !done.current) {
                const price = parsePriceBarcode(r.text) !== null;
                const verdict = latest.current.accept(r.text, price, r.format);
                if (verdict === "done") {
                  done.current = true;
                  navigator.vibrate?.(60);
                  const hit = { text: r.text, price, format: r.format, frame: grabFrame(v), orientation: ((Math.round(r.orientation / 90) * 90) % 360 + 360) % 360 };
                  leave(closing, exit, () => latest.current.onHit(hit));
                  return;
                }
                setMessage(verdict);
              }
            } catch {
              // a bad frame: try the next one
            }
          }
          timer = setTimeout(tick, TICK_MS);
        };
        void tick();
      } catch (e) {
        const name = e instanceof Error ? e.name : "";
        setStatus("error");
        setMessage(
          name === "NotAllowedError" || name === "SecurityError"
            ? "The camera is blocked for this site. Allow it in Chrome (tap the icon left of the address), or take a photo instead."
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? "No camera found on this device. Take or upload a photo instead."
              : name === "NotReadableError"
                ? "Another app is using the camera. Close it and try again, or take a photo instead."
                : reader === null
                  ? "The barcode reader didn't load (no signal?). Take a photo instead: it's read on the server."
                  : "The camera didn't start. Take a photo instead.",
        );
      }
    })();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      clearTimeout(slowTimer);
      stream?.getTracks().forEach((t) => t.stop());
      window.removeEventListener("popstate", onPop);
      document.body.style.overflow = overflow;
    };
  }, []);

  const close = (why?: "photo") => leave(closing, exit, () => latest.current.onClose(why));

  const toggleTorch = async () => {
    const t = track.current;
    if (!t || torch === null) return;
    try {
      await t.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Barcode scanner" className="fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <video ref={video} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover" />
      {/* dim everything but the box */}
      <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div ref={boxRef} className="relative aspect-[2/1] w-[86%] max-w-md rounded-3xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.55)]">
          {["top-0 left-0 border-t-4 border-l-4 rounded-tl-3xl", "top-0 right-0 border-t-4 border-r-4 rounded-tr-3xl", "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-3xl", "bottom-0 right-0 border-b-4 border-r-4 rounded-br-3xl"].map((c) => (
            <span key={c} className={`absolute h-10 w-10 border-tag ${c}`} />
          ))}
          {status !== "error" && <span className="absolute inset-x-6 top-1/2 h-0.5 animate-pulse rounded-full bg-tag/80" />}
        </div>
      </div>

      <div className="relative flex items-center justify-between p-3 pt-[max(env(safe-area-inset-top),12px)]">
        <button type="button" onClick={() => close()} aria-label="Close the scanner" className="flex h-12 w-12 items-center justify-center rounded-full bg-black/50">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        {torch !== null && (
          <button
            type="button"
            onClick={toggleTorch}
            aria-pressed={torch}
            aria-label="Light"
            className={`flex h-12 items-center gap-2 rounded-full px-4 text-[15px] font-bold ${torch ? "bg-tag text-ink" : "bg-black/50"}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 2h6l-1 7h3l-7 13 1-9H8z" />
            </svg>
            Light
          </button>
        )}
      </div>

      <div className="relative mt-auto space-y-3 p-4 pb-[max(env(safe-area-inset-bottom),20px)]">
        <p aria-live="polite" className="rounded-2xl bg-black/60 px-4 py-3 text-center text-[16px] leading-snug font-semibold">
          {status === "starting"
            ? "Starting the camera…"
            : status === "error"
              ? message
              : (message ?? (status === "slow" ? "Move closer so the barcode fills the box. Tilt a little if there's glare." : hint))}
        </p>
        <button type="button" onClick={() => close("photo")} className="h-12 w-full rounded-2xl bg-white/15 text-[15px] font-bold active:bg-white/25">
          Take a photo instead
        </button>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The on-screen box in the camera picture's own pixels. The video fills the
 * screen (object-fit: cover), so part of the picture is cut off at the sides
 * or the top; `margin` grows the box by that share on each side.
 */
export function boxInVideo(v: HTMLVideoElement, box: HTMLElement | null, margin: number) {
  const w = v.videoWidth;
  const h = v.videoHeight;
  const el = v.getBoundingClientRect();
  if (!box || !el.width || !el.height) return { sx: 0, sy: h * 0.2, sw: w, sh: h * 0.6 };
  const scale = Math.max(el.width / w, el.height / h); // screen px per video px
  const offX = (w * scale - el.width) / 2;
  const offY = (h * scale - el.height) / 2;
  const b = box.getBoundingClientRect();
  const mx = b.width * margin;
  const my = b.height * margin;
  const sx = Math.max(0, (b.left - el.left - mx + offX) / scale);
  const sy = Math.max(0, (b.top - el.top - my + offY) / scale);
  const ex = Math.min(w, (b.right - el.left + mx + offX) / scale);
  const ey = Math.min(h, (b.bottom - el.top + my + offY) / scale);
  return { sx, sy, sw: Math.max(1, ex - sx), sh: Math.max(1, ey - sy) };
}

function grabFrame(v: HTMLVideoElement): string {
  const scale = Math.min(1, FRAME_EDGE / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(v.videoWidth * scale);
  c.height = Math.round(v.videoHeight * scale);
  c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.92);
}
