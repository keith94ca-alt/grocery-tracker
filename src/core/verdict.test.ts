import { describe, expect, it } from "vitest";
import { normalize } from "./prices";
import { type PaidPrice, findBaseline, formatDelta, judge } from "./verdict";

const TODAY = "2026-04-01";
const paid = (
  priceCents: number,
  quantity: number,
  unit: "kg" | "lb" | "each" | "g",
  storeName: string,
  paidOn: string,
  extra: Partial<PaidPrice> = {},
): PaidPrice => ({
  ...normalize({ priceCents, quantity, unit }),
  storeName,
  paidOn,
  isSale: false,
  local: true,
  ...extra,
});

describe("findBaseline", () => {
  const history = [
    paid(739, 1, "kg", "Costco", "2026-03-12"),
    paid(899, 1, "kg", "FreshCo", "2026-02-01"),
    paid(599, 1, "kg", "No Frills", "2026-03-01", { isSale: true }),
    paid(649, 1, "kg", "Stemmlers", "2026-03-19", { local: false }),
  ];

  it("is the lowest regular local price, ignoring sales and away stores", () => {
    const b = findBaseline(history, "mass", TODAY);
    expect(b?.storeName).toBe("Costco");
    expect(b?.centsPerCanonical).toBeCloseTo(739);
    expect(b?.stale).toBe(false);
  });

  it("falls back to the lowest price in the window before the last purchase, flagged stale", () => {
    const b = findBaseline(history, "mass", "2026-12-10");
    expect(b?.storeName).toBe("Costco");
    expect(b?.stale).toBe(true);
  });

  it("the fallback picks the lowest, not the newest (test-env ground beef case)", () => {
    const beef = [paid(1379, 1, "kg", "Costco", "2026-03-12"), paid(849, 1, "lb", "Stemmlers", "2026-03-19")];
    expect(findBaseline(beef, "mass", "2026-12-10")?.storeName).toBe("Costco");
  });

  it("the fallback ignores prices from long before the last purchase", () => {
    const old = [paid(500, 1, "kg", "Costco", "2025-01-10"), paid(900, 1, "kg", "FreshCo", "2026-03-01")];
    expect(findBaseline(old, "mass", "2026-12-10")?.storeName).toBe("FreshCo");
  });

  it("ignores future-dated prices and other kinds", () => {
    expect(findBaseline([paid(100, 1, "kg", "X", "2026-05-01")], "mass", TODAY)).toBeNull();
    expect(findBaseline(history, "count", TODAY)).toBeNull();
  });

  it("converts each-priced history with a pack size", () => {
    const b = findBaseline([paid(579, 1, "each", "Costco", "2026-03-12")], "mass", TODAY, undefined, {
      quantity: 454,
      unit: "g",
    });
    expect(b?.centsPerCanonical).toBeCloseTo(1275.33, 1);
  });
});

describe("judge", () => {
  const costcoThighs = findBaseline([paid(739, 1, "kg", "Costco", "2026-03-12")], "mass", TODAY);

  it("Sobeys $4.49/lb is a skip against Costco $7.39/kg", () => {
    const j = judge(normalize({ priceCents: 449, quantity: 1, unit: "lb" }), costcoThighs);
    expect(j.verdict).toBe("skip");
    expect(formatDelta(j.delta!)).toBe("+34%");
  });

  it("T&T drumsticks $1.88/lb is good against $6.59/kg", () => {
    const base = findBaseline([paid(659, 1, "kg", "Costco", "2026-03-12")], "mass", TODAY);
    const j = judge(normalize({ priceCents: 188, quantity: 1, unit: "lb" }), base);
    expect(j.verdict).toBe("good");
    expect(formatDelta(j.delta!)).toBe("−37%");
  });

  it("within ±5% is the same", () => {
    expect(judge(normalize({ priceCents: 760, quantity: 1, unit: "kg" }), costcoThighs).verdict).toBe("same");
    expect(judge(normalize({ priceCents: 700, quantity: 1, unit: "kg" }), costcoThighs).verdict).toBe("good");
  });

  it("judges an away-store price against the local baseline (Kitchener record)", () => {
    const groundBeef = findBaseline([paid(1379, 1, "kg", "Costco", "2026-03-12")], "mass", TODAY);
    const stemmlers = judge(normalize({ priceCents: 849, quantity: 1, unit: "lb" }), groundBeef);
    expect(stemmlers.verdict).toBe("skip");
    expect(formatDelta(stemmlers.delta!)).toBe("+36%");
  });

  it("is unknown when units can't be related, new with no history", () => {
    const butter = findBaseline([paid(579, 1, "each", "Costco", "2026-03-12")], "count", TODAY);
    const flyer454g = normalize({ priceCents: 599, quantity: 454, unit: "g" });
    expect(judge(flyer454g, butter).verdict).toBe("unknown");
    const withPack = judge(flyer454g, butter, undefined, { quantity: 454, unit: "g" });
    expect(withPack.verdict).toBe("same");
    expect(judge(flyer454g, null).verdict).toBe("new");
  });
});

describe("formatDelta", () => {
  it("formats with real minus signs", () => {
    expect(formatDelta(-0.477)).toBe("−48%");
    expect(formatDelta(0.339)).toBe("+34%");
    expect(formatDelta(0.001)).toBe("±0%");
  });
});
