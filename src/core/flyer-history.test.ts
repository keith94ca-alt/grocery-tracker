import { describe, expect, it } from "vitest";
import { historyNote, percentOff } from "./flyer-history";

const kg = (c: number) => ({ kind: "mass" as const, centsPerCanonical: c });
const past = [
  { weekStart: "2026-11-05", storeName: "Metro", price: kg(1100) },
  { weekStart: "2026-11-19", storeName: "FreshCo", price: kg(880) },
  { weekStart: "2026-12-03", storeName: "Sobeys", price: kg(990) },
];

describe("historyNote", () => {
  it("is the lowest when nothing earlier beat it (counting the span in weeks)", () => {
    expect(historyNote(kg(860), past, "2026-12-10")).toEqual({ kind: "lowest", weeks: 6 });
    expect(historyNote(kg(890), past, "2026-12-10")).toEqual({ kind: "lowest", weeks: 6 }); // within 2%
  });
  it("otherwise names the lower earlier price", () => {
    expect(historyNote(kg(990), past, "2026-12-10")).toEqual({ kind: "wasLower", than: past[1] });
  });
  it("doesn't call it the lowest after only a week or two of flyers", () => {
    expect(historyNote(kg(860), past.slice(2), "2026-12-10")).toBeNull();
    expect(historyNote(kg(990), past.slice(1, 2), "2026-12-10")).toMatchObject({ kind: "wasLower" });
  });
  it("needs an earlier week priced the same way", () => {
    expect(historyNote(kg(990), [], "2026-12-10")).toBeNull();
    expect(historyNote({ kind: "count", centsPerCanonical: 500 }, past, "2026-12-10")).toBeNull();
    expect(historyNote(kg(990), [{ ...past[0]!, weekStart: "2026-12-10" }], "2026-12-10")).toBeNull();
    expect(historyNote(null, past, "2026-12-10")).toBeNull();
  });
});

describe("percentOff", () => {
  it.each([
    [899, 1299, 31],
    [347, 487, 29],
    [500, 500, null],
    [500, null, null],
    [600, 500, null],
  ])("%i reg %s -> %s", (now, reg, pct) => expect(percentOff(now, reg)).toBe(pct));
});
