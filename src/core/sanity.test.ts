import { describe, expect, it } from "vitest";
import { type PriceInput, normalize } from "./prices";
import { unusualPrice } from "./sanity";

const check = (input: PriceInput, usualPerKg?: number) =>
  unusualPrice(input, normalize(input), usualPerKg ? { kind: "mass", centsPerCanonical: usualPerKg } : null);

describe("unusualPrice", () => {
  it("asks about 454 kg", () => expect(check({ priceCents: 1000, quantity: 454, unit: "kg" })).toMatch(/454 kg/));
  it("asks about 1.25 g", () => expect(check({ priceCents: 1000, quantity: 1.25, unit: "g" })).not.toBeNull());
  it("asks when it's 5x off the usual, either way", () => {
    expect(check({ priceCents: 7390, quantity: 1, unit: "kg" }, 739)).not.toBeNull();
    expect(check({ priceCents: 100, quantity: 1, unit: "kg" }, 739)).not.toBeNull();
  });
  it("stays quiet for real prices", () => {
    expect(check({ priceCents: 2147, quantity: 2.905, unit: "kg" }, 739)).toBeNull();
    expect(check({ priceCents: 144, quantity: 10, unit: "lb" })).toBeNull(); // Giant Tiger potatoes
    expect(check({ priceCents: 1299, quantity: 5, unit: "g" })).toMatch(/kg/); // saffron: just a question
    expect(check({ priceCents: 95, quantity: 100, unit: "g" }, 1100)).toBeNull();
  });
});
