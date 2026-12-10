import { describe, expect, it } from "vitest";
import { parseBackup } from "./backup";

const good = {
  app: "grocery-tracker",
  version: 1,
  exportedAt: "2026-12-10T20:00:00.000Z",
  stores: [{ id: 1, name: "Costco", local: true }, { id: 2, name: "Stemmlers", local: false }],
  products: [{ id: 5, name: "Lean Ground Beef", category: "Meat", kind: "mass" }],
  prices: [
    { id: 9, productId: 5, storeId: 1, priceCents: 1379, quantity: 1, unit: "kg", isSale: false, paidOn: "2026-03-12", note: null, createdAt: "2026-03-12T17:00:00.000Z" },
  ],
  packSizes: [{ productId: 5, storeId: 1, quantity: 1.5, unit: "kg" }],
  listItems: [{ name: "Lean Ground Beef", productId: 5, checked: false, sortOrder: 1, createdAt: "2026-12-10T00:00:00.000Z" }],
  matchRules: [{ productId: 5, flyerKey: "beef ground medium", status: "rejected" }],
  flyerSizes: [],
  settings: [{ key: "unitPref", value: "metric" }],
};

describe("parseBackup", () => {
  it("accepts a valid backup", () => {
    const r = parseBackup(structuredClone(good));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.backup.prices[0]!.priceCents).toBe(1379);
  });
  it("rejects other files", () => {
    expect(parseBackup({ hello: 1 })).toEqual({ ok: false, error: "This isn't a Grocery Tracker backup" });
    expect(parseBackup([])).toMatchObject({ ok: false });
    expect(parseBackup({ ...good, version: 99 })).toMatchObject({ ok: false });
  });
  it("rejects broken references and bad values", () => {
    const badRef = structuredClone(good);
    badRef.prices[0]!.storeId = 42;
    expect(parseBackup(badRef)).toEqual({ ok: false, error: "price 1: unknown store 42" });
    const badUnit = structuredClone(good);
    badUnit.prices[0]!.unit = "stone";
    expect(parseBackup(badUnit)).toMatchObject({ ok: false });
    const badDate = structuredClone(good);
    badDate.prices[0]!.paidOn = "12/03/2026";
    expect(parseBackup(badDate)).toMatchObject({ ok: false });
    const dupStore = structuredClone(good);
    dupStore.stores.push({ id: 3, name: "costco", local: true });
    expect(parseBackup(dupStore)).toEqual({ ok: false, error: "Duplicate store names" });
  });
});
