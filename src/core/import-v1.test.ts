import { describe, expect, it } from "vitest";
import { convertV1, storeKey, type V1Data } from "./import-v1";

// Shapes and values from the test env's v1 data.
const data: V1Data = {
  items: [
    { id: 8, name: "Chicken Breast", category: "Meat", unit: "per kg" },
    { id: 10, name: "Chicken Drumsticks", category: "Meat", unit: "per L" }, // v1 unit corruption
    { id: 6, name: "Lean Ground Beef", category: "Meat", unit: "per kg" },
    { id: 14, name: "Salted Butter", category: "Dairy", unit: "each", targetPrice: 5 },
    { id: 20, name: "Tortilla", category: "Pantry", unit: "each" },
  ],
  entries: [
    { id: 1, itemId: 6, price: 8.49, quantity: 1, unit: "per lb", store: "Stemmlers", source: "manual", priceType: "normal", date: new Date("2026-03-19T00:00:00.000Z"), notes: null },
    { id: 2, itemId: 6, price: 13.79, quantity: 1, unit: "per kg", store: "Costco", source: "manual", priceType: "normal", date: "2026-03-12T00:00:00.000Z", notes: null },
    { id: 3, itemId: 10, price: 6.59, quantity: 1, unit: "per kg", store: "Costco", source: "manual", priceType: "normal", date: 1773273600000, notes: null },
    { id: 4, itemId: 14, price: 5.79, quantity: 1, unit: "each", store: "costco ", source: "manual", priceType: "sale", date: "2026-03-12T00:00:00.000Z", notes: " multi-pack " },
    { id: 5, itemId: 8, price: 8.0, quantity: 1, unit: "per kg", store: "FreshCo", source: "flyer", priceType: "normal", date: "2026-03-12T00:00:00.000Z", notes: null },
    { id: 6, itemId: 8, price: 12.0, quantity: 2, unit: "per 100g", store: "Metro", source: "receipt", priceType: null, date: "2026-03-20T02:30:00.000Z", notes: null },
    { id: 7, itemId: 99, price: 1, quantity: 1, unit: "each", store: "Costco", source: "manual", priceType: "normal", date: "2026-03-12", notes: null },
  ],
  list: [
    { id: 1, name: "Salted Butter", checked: 0, itemId: 14, sortOrder: 0 },
    { id: 2, name: "chicken breast", checked: false, itemId: null, sortOrder: 0 },
    { id: 3, name: "pixel buds", checked: true, itemId: null, sortOrder: 0 },
    { id: 4, name: "  ", checked: false, itemId: null, sortOrder: 0 },
  ],
  stores: [{ id: 1, name: "Costco" }, { id: 2, name: "St. Jacobs Market" }],
};

const result = convertV1(data);

describe("convertV1", () => {
  it("imports paid prices and skips flyer notes and orphans", () => {
    expect(result.report.prices).toBe(5);
    expect(result.report.skipped.map((s) => s.why)).toEqual([
      "flyer note, not a price you paid",
      "its item no longer exists",
    ]);
  });

  it("keeps per-lb prices in lb and reads every date format", () => {
    const stemmlers = result.prices.find((p) => p.v1Id === 1)!;
    expect(stemmlers).toMatchObject({ unit: "lb", quantity: 1, priceCents: 849, paidOn: "2026-03-19", kind: "mass" });
    expect(stemmlers.centsPerCanonical).toBeCloseTo(1871.72, 1);
    expect(result.prices.find((p) => p.v1Id === 3)!.paidOn).toBe("2026-03-12");
    expect(result.prices.find((p) => p.v1Id === 6)).toMatchObject({ unit: "g", quantity: 200, paidOn: "2026-03-19" });
  });

  it("works out a product's kind from how it was bought", () => {
    expect(result.products.find((p) => p.name === "Chicken Drumsticks")!.kind).toBe("mass");
    expect(result.products.find((p) => p.name === "Tortilla")!.kind).toBe("count");
    expect(result.report.notes.some((n) => n.startsWith("Chicken Drumsticks"))).toBe(true);
  });

  it("keeps sale flags and notes, and merges store names that differ only in case/space", () => {
    const butter = result.prices.find((p) => p.v1Id === 4)!;
    expect(butter).toMatchObject({ isSale: true, note: "multi-pack", storeKey: "costco" });
    // FreshCo only appeared on a skipped flyer note, so it isn't created.
    expect(result.stores.map((s) => s.name).sort()).toEqual(["Costco", "Metro", "St. Jacobs Market", "Stemmlers"]);
  });

  it("links the shopping list by id or name and drops blank rows", () => {
    expect(result.list).toEqual([
      { name: "Salted Butter", productV1Id: 14, checked: false, sortOrder: 0 },
      { name: "chicken breast", productV1Id: 8, checked: false, sortOrder: 0 },
      { name: "pixel buds", productV1Id: null, checked: true, sortOrder: 0 },
    ]);
  });

  it("notes dropped target prices", () => {
    expect(result.report.notes.some((n) => n.includes("target price"))).toBe(true);
  });

  it("keeps v1 categories we know and guesses the rest", () => {
    const r = convertV1({
      items: [
        { id: 1, name: "12 Grain Bread", category: null, unit: "each" },
        { id: 2, name: "Plain yogurt", category: "Other", unit: "each" },
        { id: 3, name: "Chicken Thighs", category: "meat", unit: "per kg" },
        { id: 4, name: "Mystery", category: "Stuff", unit: "each" },
      ],
      entries: [],
      list: [],
      stores: [],
    });
    expect(r.products.map((p) => p.category)).toEqual(["Bakery", "Dairy", "Meat", "Other"]);
  });

  it("normalizes store keys", () => {
    expect(storeKey("  St. Jacobs   Market ")).toBe("st jacobs market");
  });
});
