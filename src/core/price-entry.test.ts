import { describe, expect, it } from "vitest";
import { buildPriceInput, formFromInput, parseAmount, parseMoney, parseOptionalSize } from "./price-entry";

describe("parseMoney", () => {
  it.each([
    ["$4.49", 449], ["4,49", 449], ["21.47", 2147], ["7", 700], [".99", 99], [" $ 5.9 ", 590], ["1,299.00", 129900], ["4.", 400],
  ])("%s", (s, cents) => expect(parseMoney(s)).toBe(cents));
  it.each(["", "abc", "0", "-3", "4.499", "1e3"])("rejects %s", (s) => expect(parseMoney(s)).toBeNull());
});

describe("buildPriceInput", () => {
  it("Costco label: total + weight", () => {
    expect(buildPriceInput({ mode: "total", price: "21.47", amount: "2.905", amountUnit: "kg" })).toEqual({
      ok: true,
      input: { priceCents: 2147, quantity: 2.905, unit: "kg" },
    });
  });
  it("per lb / per 100 g", () => {
    expect(buildPriceInput({ mode: "per", price: "4.49", perUnit: "lb" })).toEqual({
      ok: true,
      input: { priceCents: 449, quantity: 1, unit: "lb" },
    });
    expect(buildPriceInput({ mode: "per", price: "0.95", perUnit: "100g" })).toEqual({
      ok: true,
      input: { priceCents: 95, quantity: 100, unit: "g" },
    });
  });
  it("each defaults to one; multi-buy needs 2+", () => {
    expect(buildPriceInput({ mode: "each", price: "5.79" })).toEqual({ ok: true, input: { priceCents: 579, quantity: 1, unit: "each" } });
    expect(buildPriceInput({ mode: "multi", price: "7", count: "2" })).toEqual({ ok: true, input: { priceCents: 700, quantity: 2, unit: "each" } });
    expect(buildPriceInput({ mode: "multi", price: "7", count: "1" }).ok).toBe(false);
  });
  it("explains what's missing", () => {
    expect(buildPriceInput({ mode: "total", price: "", amount: "1", amountUnit: "kg" })).toEqual({ ok: false, error: "Enter the price" });
    expect(buildPriceInput({ mode: "total", price: "5", amountUnit: "kg" }).ok).toBe(false);
    expect(buildPriceInput({ mode: "total", price: "5", amount: "2", amountUnit: "each" }).ok).toBe(false);
  });
});

describe("formFromInput", () => {
  it("round-trips every mode", () => {
    for (const form of [
      { mode: "total", price: "21.47", amount: "2.905", amountUnit: "kg" },
      { mode: "per", price: "4.49", perUnit: "lb" },
      { mode: "per", price: "0.95", perUnit: "100g" },
      { mode: "each", price: "5.79" },
      { mode: "multi", price: "7.00", count: "2" },
    ] as const) {
      const built = buildPriceInput(form);
      expect(built.ok).toBe(true);
      if (built.ok) expect(buildPriceInput(formFromInput(built.input))).toEqual(built);
    }
  });
});

describe("parseAmount", () => {
  it.each([
    ["2.905", "kg", 2.905], ["2,905", "kg", 2.905], ["454", "g", 454], ["1/2", "kg", 0.5], ["1 1/2", "lb", 1.5], ["1½", "lb", 1.5], [".5", "kg", 0.5],
    ["1,250", "g", 1250], ["1,250", "mL", 1250], ["1,250", "kg", 1.25], ["0,454", "g", 0.454], ["1,250.5", "g", 1250.5], ["2,5", "g", 2.5],
  ] as const)("%s %s", (s, unit, n) => expect(parseAmount(s, unit)).toBeCloseTo(n, 6));
  it.each(["", "abc", "1.2.3", "2 x 454", "2.905kg", "1/0", "0", "-1", "1e9", "999999999"])("rejects %s", (s) => expect(parseAmount(s, "kg")).toBeNull());
  it("an unreadable optional size is an error, not 'no size'", () => {
    expect(parseOptionalSize("  ", "g")).toEqual({ ok: true, size: null });
    expect(parseOptionalSize("2 x 454", "g").ok).toBe(false);
  });
});

describe("mode switches", () => {
  it("Each ignores a count left over from Multi-buy", () => {
    expect(buildPriceInput({ mode: "each", price: "2.00", count: "3" })).toEqual({ ok: true, input: { priceCents: 200, quantity: 1, unit: "each" } });
    const edited = { ...formFromInput({ priceCents: 700, quantity: 2, unit: "each" }), mode: "each" as const, price: "3.50" };
    expect(buildPriceInput(edited)).toEqual({ ok: true, input: { priceCents: 350, quantity: 1, unit: "each" } });
  });
  it("refuses absurd prices and part items", () => {
    expect(buildPriceInput({ mode: "each", price: "99999999999" }).ok).toBe(false);
    expect(buildPriceInput({ mode: "multi", price: "7", count: "2.5" }).ok).toBe(false);
  });
});
