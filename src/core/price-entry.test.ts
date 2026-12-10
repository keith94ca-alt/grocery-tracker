import { describe, expect, it } from "vitest";
import { buildPriceInput, formFromInput, parseMoney } from "./price-entry";

describe("parseMoney", () => {
  it.each([
    ["$4.49", 449], ["4,49", 449], ["21.47", 2147], ["7", 700], [".99", 99], [" $ 5.9 ", 590],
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
