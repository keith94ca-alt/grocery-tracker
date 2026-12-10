import { describe, expect, it } from "vitest";
import { GRAMS_PER_LB, fromBase, kindOf, parseUnit, toBase } from "./units";

describe("parseUnit", () => {
  it.each([
    ["LB", "lb"], ["lbs", "lb"], ["/lb", "lb"], ["per kg", "kg"], ["Kg", "kg"], ["kilo", "kg"],
    ["g", "g"], ["grams", "g"], ["ml", "mL"], ["ML", "mL"], ["L", "L"], ["litre", "L"],
    ["ea", "each"], ["ea.", "each"], ["EACH", "each"], ["ct", "each"], ["pk", "each"], ["oz", "oz"],
  ])("%s -> %s", (input, expected) => {
    expect(parseUnit(input)).toBe(expected);
  });
  it("rejects unknown tokens", () => {
    expect(parseUnit("bunch")).toBeNull();
    expect(parseUnit("")).toBeNull();
  });
});

describe("conversion", () => {
  it("uses the exact pound", () => {
    expect(toBase(1, "lb")).toBe(GRAMS_PER_LB);
    expect(toBase(2.905, "kg")).toBeCloseTo(2905);
  });
  it("round-trips through base units", () => {
    expect(fromBase(toBase(3, "lb"), "mass", "lb")).toBeCloseTo(3);
    expect(fromBase(1500, "volume", "L")).toBe(1.5);
  });
  it("refuses to convert across kinds", () => {
    expect(() => fromBase(1000, "mass", "L")).toThrow();
    expect(kindOf("mL")).toBe("volume");
  });
});
