"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { specialEnds } from "@/core/dates";
import { formatCents } from "@/core/prices";
import { BTN, DealPhoto, SignPrice, StoreIcon } from "./ui";

export interface DealInfo {
  storeName: string;
  storeLogo: string | null;
  priceText: string;
  /** the flyer's own name for the item */
  name: string;
  saleStory?: string | null;
  regularCents?: number | null;
  validTo?: string | null;
  /** the item on Flipp (or the flyer image for a store Flipp doesn't carry) */
  flippUrl?: string | null;
}

/**
 * A flyer photo that opens bigger when tapped. Flipp only serves these at up
 * to 400 px, so "bigger" means full width with the deal's details underneath.
 * The phone's back button closes it instead of leaving the page.
 */
export function PhotoButton({
  src,
  info,
  className = "",
  children,
}: {
  src: string | null;
  info: DealInfo;
  className?: string;
  children?: React.ReactNode;
}) {
  if (!src) return <DealPhoto src={null} className={className}>{children}</DealPhoto>;
  return (
    <DealButton src={src} info={info} label={`Show the ${info.storeName} flyer photo bigger`} className="block shrink-0 text-left">
      <DealPhoto src={src} className={className}>
        {children}
        <span aria-hidden className="absolute right-1.5 bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-brand/80 text-white">
          <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round">
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
        </span>
      </DealPhoto>
    </DealButton>
  );
}

/** Anything (a comparison row, a card) that opens the deal's flyer photo and details when tapped. */
export function DealButton({
  src,
  info,
  label,
  className = "",
  children,
}: {
  src: string | null;
  info: DealInfo;
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const onClosed = useCallback(() => setOpen(false), []);
  if (!src) return <div className={className}>{children}</div>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={label} className={className}>
        {children}
      </button>
      {open && <Viewer src={src} info={info} onClosed={onClosed} />}
    </>
  );
}

function Viewer({ src, info, onClosed }: { src: string; info: DealInfo; onClosed: () => void }) {
  const closing = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // An extra history entry so Android's back button closes the photo.
    history.pushState(history.state, "", location.href);
    const onPop = () => {
      closing.current = true;
      onClosed();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !closing.current) {
        closing.current = true;
        history.back();
      }
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClosed]);

  // Every way of closing goes through history.back(), once.
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    history.back();
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${info.storeName} flyer photo`} className="fixed inset-0 z-[60] flex flex-col bg-brand/95" onClick={close}>
      <div className="flex justify-end p-3 pt-[max(env(safe-area-inset-top),12px)]">
        <button ref={closeRef} type="button" onClick={close} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 pb-[max(env(safe-area-inset-bottom),16px)]">
        <div className="animate-rise w-full max-w-md overflow-hidden rounded-[26px] bg-white shadow-lift" onClick={(e) => e.stopPropagation()}>
          {/* eslint-disable-next-line @next/next/no-img-element -- signed Flipp CDN photo */}
          <img src={src} alt={info.name} referrerPolicy="no-referrer" className="max-h-[60dvh] w-full object-contain p-3" />
          <div className="bg-card px-5 pb-5">
            <p className="flex flex-wrap items-center gap-x-3">
              <span className="tag-hole inline-flex max-w-full items-center gap-2.5 rounded-2xl bg-tag px-3.5 pt-1.5 pb-0.5 text-[42px] leading-[1.15] text-ink">
                <SignPrice text={info.priceText} className={info.priceText.length > 14 ? "text-[24px]" : ""} />
              </span>
              {info.regularCents ? <span className="text-[15px] text-muted">reg {formatCents(info.regularCents)}</span> : null}
            </p>
            <p className="mt-2.5 text-[17px] leading-snug font-bold">{info.name}</p>
            <p className="mt-1.5 flex items-center gap-2 text-[15px] font-semibold">
              <StoreIcon name={info.storeName} logo={info.storeLogo} size="sm" />
              <span className="truncate">{info.storeName}</span>
            </p>
            {(info.saleStory || info.validTo) && (
              <p className="mt-1 text-[14px] text-muted">
                {info.saleStory}
                {info.saleStory && info.validTo && " · "}
                {info.validTo && specialEnds(info.validTo)}
              </p>
            )}
            {info.flippUrl && (
              <a
                href={info.flippUrl}
                target="_blank"
                rel="noreferrer"
                className={`${BTN} mt-4 w-full`}
              >
                {/flipp\.com/.test(info.flippUrl) ? "Open in Flipp" : "Open the flyer"}
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                </svg>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
