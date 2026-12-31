"use client";

import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { nameKey } from "@/core/names";

/**
 * Suggestions under a text box, as part of the page. Replaces <datalist>,
 * whose popup on Android lists every option on top of the keyboard and can't
 * be styled or limited.
 *
 *   const s = useSuggest({ value, onChange: setValue, options });
 *   <input {...s.input} className=... />
 *   {s.list}
 */
export function useSuggest({
  value,
  onChange,
  options,
  max = 5,
  split = false,
  onPick,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  max?: number;
  /** "milk, eggs, bre…": suggest for the part after the last comma */
  split?: boolean;
  onPick?: (v: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const cut = split ? Math.max(value.lastIndexOf(","), value.lastIndexOf(";")) + 1 : 0;
  const typed = nameKey(value.slice(cut));

  const matches = useMemo(() => {
    if (!typed) return [];
    const rank = (o: string) => {
      const k = nameKey(o);
      if (!k.includes(typed)) return -1;
      if (k.startsWith(typed)) return 0;
      return k.includes(` ${typed}`) ? 1 : 2;
    };
    const found = options.map((o, i) => ({ o, i, r: rank(o) })).filter((x) => x.r >= 0);
    found.sort((a, b) => a.r - b.r || a.i - b.i);
    const list = found.slice(0, max).map((x) => x.o);
    // Already typed in full: nothing to suggest.
    return list.length === 1 && nameKey(list[0]!) === typed ? [] : list;
  }, [options, typed, max]);

  const shown = open && matches.length > 0;

  function pick(o: string) {
    const v = split && cut > 0 ? `${value.slice(0, cut)} ${o}` : o;
    onChange(v);
    onPick?.(v);
    setOpen(false);
    setActive(-1);
  }

  // Keep the box and its suggestions above the on-screen keyboard.
  useEffect(() => {
    if (!shown) return;
    const fit = () => {
      const list = listRef.current;
      const input = inputRef.current;
      if (!list || !input) return;
      const vv = window.visualViewport;
      const top = vv?.offsetTop ?? 0;
      let bottom = top + (vv?.height ?? window.innerHeight);
      // The bottom bar covers the page wherever it shows above the keyboard.
      for (const nav of document.querySelectorAll("nav")) {
        const r = nav.getBoundingClientRect();
        if (getComputedStyle(nav).position === "fixed" && r.top > top && r.top < bottom) bottom = r.top;
      }
      const overflow = list.getBoundingClientRect().bottom - (bottom - 8);
      // never scroll the box itself out of sight (sticky boxes don't move: room is 0)
      const room = input.getBoundingClientRect().top - (top + 72);
      const by = Math.min(overflow, room);
      if (by > 0) window.scrollBy({ top: by });
    };
    const t = setTimeout(fit, 50);
    window.visualViewport?.addEventListener("resize", fit);
    return () => {
      clearTimeout(t);
      window.visualViewport?.removeEventListener("resize", fit);
    };
  }, [shown, matches.length]);

  const input = {
    ref: inputRef,
    value,
    role: "combobox" as const,
    "aria-autocomplete": "list" as const,
    "aria-expanded": shown,
    "aria-controls": `${id}-list`,
    "aria-activedescendant": shown && active >= 0 ? `${id}-${active}` : undefined,
    autoComplete: "off",
    onChange: (e: { target: { value: string } }) => {
      onChange(e.target.value);
      setOpen(true);
      setActive(-1);
    },
    onFocus: () => setOpen(true),
    onBlur: () => setOpen(false),
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      if (!shown) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const n = matches.length;
        setActive((a) => (e.key === "ArrowDown" ? (a + 1) % n : (a - 1 + n) % n));
      } else if (e.key === "Enter" && active >= 0) {
        e.preventDefault();
        pick(matches[active]!);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    },
  };

  const list = shown ? (
    <ul ref={listRef} id={`${id}-list`} role="listbox" className="mt-1.5 overflow-hidden rounded-2xl border border-line bg-card text-ink shadow-lift">
      {matches.map((o, i) => (
        <li
          key={o}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === active}
          // the box keeps focus, so the keyboard stays up; picked on click, so a scroll that starts here doesn't pick
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => pick(o)}
          className={`flex min-h-12 cursor-pointer items-center border-line px-4 text-[16px] font-semibold [&:not(:first-child)]:border-t ${i === active ? "bg-chip" : "active:bg-chip"}`}
        >
          {o}
        </li>
      ))}
    </ul>
  ) : null;

  return { input, list };
}
