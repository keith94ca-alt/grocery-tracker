import { describe, expect, it } from "vitest";
import { type Offer, boughtAmount, costOf, estimateTrip, expectedFor, paidFor } from "./trip";

const offer = (o: Partial<Offer> & Pick<Offer, "input">): Offer => ({ storeName: "FreshCo", source: "special", perUnit: false, multiBuy: 1, ...o });
const thighsUsual = offer({ storeName: "Costco", source: "usual", perUnit: true, input: { priceCents: 739, quantity: 1, unit: "kg" } });
const each = (n: number) => ({ quantity: n, unit: "each" as const });
const kg = (n: number) => ({ quantity: n, unit: "kg" as const });

describe("costOf", () => {
  it("by weight, whatever unit the price is in", () => {
    expect(costOf(thighsUsual, kg(1.5))).toBeCloseTo(1108.5);
    expect(costOf(offer({ perUnit: true, input: { priceCents: 299, quantity: 1, unit: "lb" } }), kg(1))).toBeCloseTo(659.2, 0);
    expect(costOf(thighsUsual, { quantity: 3, unit: "lb" })).toBeCloseTo(1005.6, 0);
  });
  it("sealed flyer packs come whole", () => {
    const wings = offer({ input: { priceCents: 1000, quantity: 800, unit: "g" } });
    expect(costOf(wings, kg(1.5))).toBe(2000);
    expect(costOf(wings, kg(0.9))).toBe(1000); // close enough to one pack
    expect(costOf(wings, each(2))).toBe(2000);
  });
  it("multi-buys: the price of one, with or without a known size", () => {
    expect(costOf(offer({ multiBuy: 2, input: { priceCents: 700, quantity: 4, unit: "L" } }), each(1))).toBe(350);
    expect(costOf(offer({ multiBuy: 2, input: { priceCents: 700, quantity: 2, unit: "each" } }), each(3))).toBe(1050);
    expect(costOf(offer({ source: "usual", input: { priceCents: 700, quantity: 2, unit: "each" } }), each(1))).toBe(350);
  });
  it("a dozen eggs is one package", () => expect(costOf(offer({ input: { priceCents: 399, quantity: 12, unit: "each" } }), each(1))).toBe(399));
  it("a weighed pack bought before is one package too", () =>
    expect(costOf(offer({ source: "usual", input: { priceCents: 2147, quantity: 2.905, unit: "kg" } }), each(1))).toBe(2147));
  it("says so when it can't be worked out", () => {
    expect(costOf(thighsUsual, each(1))).toBeNull();
    expect(costOf(offer({ input: { priceCents: 999, quantity: 1, unit: "each" } }), kg(1))).toBeNull();
    expect(costOf({ ...thighsUsual, pack: { quantity: 2, unit: "kg" } }, each(1))).toBeCloseTo(1478);
  });
});

describe("estimateTrip", () => {
  const butter = [offer({ storeName: "Costco", source: "usual", input: { priceCents: 579, quantity: 1, unit: "each" } }), offer({ input: { priceCents: 599, quantity: 454, unit: "g" } })];
  const coke = [offer({ input: { priceCents: 199, quantity: 2, unit: "L" } })];
  const e = estimateTrip([
    { name: "Thighs", amount: kg(1.5), offers: [thighsUsual] },
    { name: "Butter", amount: each(2), offers: butter },
    { name: "Coke", amount: each(1), offers: coke },
    { name: "Bread", amount: each(1), offers: [] },
    { name: "Roast", amount: null, offers: [thighsUsual] },
  ]);
  it("adds up the cheapest of each and never hides what's missing", () => {
    expect(e.cents).toBe(1109 + 1158 + 199);
    expect(e.stores).toBe(2);
    expect(e.unpriced).toEqual([{ name: "Bread", why: "no price" }, { name: "Roast", why: "no amount" }]);
  });
  it("the best single stop is compared over the items it has", () => {
    expect(e.oneStore).toEqual({ storeName: "FreshCo", cents: 1198 + 199, items: 2, splitCents: 1158 + 199 });
  });
});

describe("paid vs projected", () => {
  it("what was handed over", () => {
    expect(paidFor({ priceCents: 2147, quantity: 2.905, unit: "kg" }, null)).toBe(2147);
    expect(paidFor({ priceCents: 739, quantity: 1, unit: "kg" }, kg(1.5))).toBe(1109);
    expect(paidFor({ priceCents: 739, quantity: 1, unit: "kg" }, null)).toBeNull();
    expect(paidFor({ priceCents: 199, quantity: 1, unit: "each" }, each(3))).toBe(597);
    expect(paidFor({ priceCents: 700, quantity: 2, unit: "each" }, each(4))).toBe(1400);
  });
  it("the projection follows the amount really bought", () => {
    const bought = boughtAmount({ priceCents: 1600, quantity: 1.8, unit: "kg" }, null);
    expect(expectedFor({ cents: 1109, amount: kg(1.5) }, bought)).toBe(1331);
    expect(expectedFor({ cents: 579, amount: each(1) }, bought)).toBe(579);
  });
});
