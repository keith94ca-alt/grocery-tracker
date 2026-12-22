import { describe, expect, it } from "vitest";
import { findByName } from "./names";
import { formatAmount, isAmount, parseListEntry, stepAmount } from "./quantity";

const items = ["Milk", "Chicken Thighs", "7 up", "12 Grain Bread"].map((name) => ({ name }));
const parse = (s: string) => parseListEntry(s, (n) => !!findByName(items, n, { loose: true }));

describe("parseListEntry", () => {
  it.each([
    ["2 milk", "milk", 2, "each"], ["milk x2", "milk", 2, "each"], ["2x milk", "milk", 2, "each"], ["3 x eggs", "eggs", 3, "each"], ["2 limes", "limes", 2, "each"],
    ["1.5 kg chicken thighs", "chicken thighs", 1.5, "kg"], ["chicken thighs 1.5kg", "chicken thighs", 1.5, "kg"], ["2 lbs of ground beef", "ground beef", 2, "lb"],
  ])("%s", (s, name, quantity, unit) => expect(parse(s)).toEqual({ name, amount: { quantity, unit } }));
  it.each(["Milk", "7 up", "12 grain bread", "3 cheese blend", "Butter 454 g", "2% milk", "Vitamin B12", "Windex", "Lynx", "100 plus"])("%s stays a name", (s) =>
    expect(parse(s)).toEqual({ name: s, amount: null }),
  );
});

describe("stepAmount", () => {
  it("packages", () => {
    expect(stepAmount(null, 1, "count", false)).toEqual({ quantity: 2, unit: "each" });
    expect(stepAmount({ quantity: 1, unit: "each" }, -1, "count", false).quantity).toBe(1);
  });
  it("weights go in half kilos or whole pounds", () => {
    expect(stepAmount(null, 1, "mass", false)).toEqual({ quantity: 1, unit: "kg" });
    expect(stepAmount({ quantity: 2.905, unit: "kg" }, 1, "mass", false).quantity).toBe(3);
    expect(stepAmount({ quantity: 2.905, unit: "kg" }, -1, "mass", false).quantity).toBe(2.5);
    expect(stepAmount({ quantity: 0.5, unit: "kg" }, -1, "mass", false).quantity).toBe(0.5);
    expect(stepAmount({ quantity: 3, unit: "lb" }, 1, "mass", true)).toEqual({ quantity: 4, unit: "lb" });
  });
  it("keeps packages of a weighed item as packages", () => expect(stepAmount({ quantity: 1, unit: "each" }, 1, "mass", false)).toEqual({ quantity: 2, unit: "each" }));
});

it("isAmount / formatAmount", () => {
  expect(isAmount({ quantity: 2, unit: "each" })).toBe(true);
  expect(isAmount({ quantity: 1.5, unit: "each" })).toBe(false);
  expect(isAmount({ quantity: 1.5, unit: "kg" })).toBe(true);
  expect(isAmount({ quantity: 1e9, unit: "kg" })).toBe(false);
  expect(isAmount({ quantity: 1, unit: "stone" })).toBe(false);
  expect(formatAmount({ quantity: 1.5, unit: "kg" })).toBe("1.5 kg");
});
