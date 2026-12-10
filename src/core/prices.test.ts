import { describe, expect, it } from "vitest";
import {
  describeInput,
  formatCents,
  formatUnitPrice,
  formatUnitPriceInline,
  normalize,
  parsePriceText,
  toKind,
} from "./prices";

describe("normalize + format", () => {
  it("per-lb flyer price converts to per kg (the Sobeys thighs case)", () => {
    const n = normalize({ priceCents: 449, quantity: 1, unit: "lb" });
    expect(n.kind).toBe("mass");
    expect(formatUnitPrice(n)).toEqual({ primary: "$9.90/kg", secondary: "$4.49/lb" });
  });

  it("Costco total + label weight", () => {
    const n = normalize({ priceCents: 2147, quantity: 2.905, unit: "kg" });
    expect(formatUnitPriceInline(n)).toBe("$7.39/kg ($3.35/lb)");
  });

  it("imperial preference puts lb first", () => {
    const n = normalize({ priceCents: 800, quantity: 1, unit: "kg" });
    expect(formatUnitPrice(n, "imperial")).toEqual({ primary: "$3.63/lb", secondary: "$8.00/kg" });
  });

  it("per 100 g and per 100 mL scale correctly (v1 read /100ml as per litre)", () => {
    expect(formatUnitPrice(normalize({ priceCents: 95, quantity: 100, unit: "g" })).primary).toBe("$9.50/kg");
    expect(formatUnitPrice(normalize({ priceCents: 199, quantity: 100, unit: "mL" })).primary).toBe("$19.90/L");
  });

  it("counts are per item", () => {
    expect(formatUnitPrice(normalize({ priceCents: 700, quantity: 2, unit: "each" }))).toEqual({
      primary: "$3.50 ea",
      secondary: null,
    });
  });

  it("rejects zero quantity", () => {
    expect(() => normalize({ priceCents: 100, quantity: 0, unit: "kg" })).toThrow();
  });
});

describe("toKind (pack sizes)", () => {
  const butterEach = normalize({ priceCents: 579, quantity: 1, unit: "each" });
  it("each -> per kg with a pack size", () => {
    const perKg = toKind(butterEach, "mass", { quantity: 454, unit: "g" });
    expect(perKg?.kind).toBe("mass");
    expect(perKg?.centsPerCanonical).toBeCloseTo(1275.33, 1);
  });
  it("per kg -> each with a pack size", () => {
    const perKg = normalize({ priceCents: 1319, quantity: 1, unit: "kg" });
    expect(toKind(perKg, "count", { quantity: 454, unit: "g" })?.centsPerCanonical).toBeCloseTo(598.8, 1);
  });
  it("refuses without a pack size, or with the wrong kind of pack", () => {
    expect(toKind(butterEach, "mass")).toBeNull();
    expect(toKind(butterEach, "mass", { quantity: 1, unit: "L" })).toBeNull();
  });
  it("same kind is unchanged", () => {
    expect(toKind(butterEach, "count")).toBe(butterEach);
  });
});

describe("parsePriceText", () => {
  it.each([
    ["$4.49/lb", { priceCents: 449, quantity: 1, unit: "lb" }],
    ["4.49 per kg", { priceCents: 449, quantity: 1, unit: "kg" }],
    ["$0.95/100 g", { priceCents: 95, quantity: 100, unit: "g" }],
    ["$1.99/100ml", { priceCents: 199, quantity: 100, unit: "mL" }],
    ["2/$7", { priceCents: 700, quantity: 2, unit: "each" }],
    ["2 for $7.00", { priceCents: 700, quantity: 2, unit: "each" }],
    ["$21.47 for 2.905 kg", { priceCents: 2147, quantity: 2.905, unit: "kg" }],
    ["$3.49 ea", { priceCents: 349, quantity: 1, unit: "each" }],
    ["$5.99", { priceCents: 599, quantity: 1, unit: "each" }],
    ["4,49/kg", { priceCents: 449, quantity: 1, unit: "kg" }],
  ])("%s", (text, expected) => {
    expect(parsePriceText(text)).toEqual(expected);
  });
  it.each(["", "cheap", "$4.49/bunch", "$/kg"])("rejects %s", (text) => {
    expect(parsePriceText(text)).toBeNull();
  });
});

describe("describeInput / formatCents", () => {
  it("describes the price as stated", () => {
    expect(describeInput({ priceCents: 449, quantity: 1, unit: "lb" })).toBe("$4.49/lb");
    expect(describeInput({ priceCents: 2147, quantity: 2.905, unit: "kg" })).toBe("$21.47 for 2.905 kg");
    expect(describeInput({ priceCents: 700, quantity: 2, unit: "each" })).toBe("2 for $7.00");
    expect(describeInput({ priceCents: 579, quantity: 1, unit: "each" })).toBe("$5.79 each");
  });
  it("rounds to the cent", () => {
    expect(formatCents(989.87)).toBe("$9.90");
    expect(formatCents(0)).toBe("$0.00");
  });
});
