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

describe("label codes", () => {
  it("are optional (older backups) and kept when present", () => {
    const r = parseBackup(structuredClone(good));
    expect(r.ok && r.backup.labelCodes).toEqual([]);
    const withCodes = { ...structuredClone(good), labelCodes: [{ storeId: 1, code: "55501", productId: 5 }, { storeId: 1, code: "55501", productId: 5 }] };
    const r2 = parseBackup(withCodes);
    expect(r2.ok && r2.backup.labelCodes).toEqual([{ storeId: 1, code: "55501", productId: 5 }]);
    expect(parseBackup({ ...structuredClone(good), labelCodes: [{ storeId: 1, code: "x", productId: 5 }] })).toMatchObject({ ok: false });
    expect(parseBackup({ ...structuredClone(good), labelCodes: [{ storeId: 7, code: "55501", productId: 5 }] })).toMatchObject({ ok: false });
  });

  it("product barcodes: optional in older backups, normalised codes only, one item per code", () => {
    const r = parseBackup(structuredClone(good));
    expect(r.ok && r.backup.productCodes).toEqual([]);
    const withCodes = { ...structuredClone(good), productCodes: [{ code: "0062891512345", productId: 5 }, { code: "0062891512345", productId: 5 }, { code: "96385074", productId: 5 }] };
    const r2 = parseBackup(withCodes);
    expect(r2.ok && r2.backup.productCodes).toEqual([{ code: "0062891512345", productId: 5 }, { code: "96385074", productId: 5 }]);
    // not normalised (UPC-A without the leading 0), a bad check digit, an in-store code, an unknown item
    expect(parseBackup({ ...structuredClone(good), productCodes: [{ code: "062891512345", productId: 5 }] })).toMatchObject({ ok: false });
    expect(parseBackup({ ...structuredClone(good), productCodes: [{ code: "0062891512346", productId: 5 }] })).toMatchObject({ ok: false });
    expect(parseBackup({ ...structuredClone(good), productCodes: [{ code: "0255501526720", productId: 5 }] })).toMatchObject({ ok: false });
    expect(parseBackup({ ...structuredClone(good), productCodes: [{ code: "0062891512345", productId: 99 }] })).toMatchObject({ ok: false });
  });
});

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
  });
  it("merges names that only differ in case or accents instead of refusing the file", () => {
    const b = structuredClone(good);
    b.stores.push({ id: 3, name: "costco", local: true });
    b.products.push({ id: 6, name: "Crème fraîche", category: "Dairy", kind: "count" }, { id: 7, name: "CRÈME FRAÎCHE", category: "Other", kind: "count" });
    b.prices.push({ ...b.prices[0]!, id: 10, productId: 7, storeId: 3 });
    b.packSizes.push({ productId: 5, storeId: 3, quantity: 2, unit: "kg" });
    b.listItems.push({ ...b.listItems[0]!, name: "Crème fraîche", productId: 6 }, { ...b.listItems[0]!, name: "CRÈME FRAÎCHE", productId: 7 });
    const r = parseBackup(b);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.products.map((p) => p.id)).toEqual([5, 6]);
    expect(r.backup.stores.map((s) => s.id)).toEqual([1, 2]);
    expect(r.backup.prices[1]).toMatchObject({ productId: 6, storeId: 1 });
    expect(r.backup.packSizes).toHaveLength(1);
    expect(r.backup.listItems).toHaveLength(2);
  });
  it("refuses empty and cut-off files", () => {
    expect(parseBackup({ app: "grocery-tracker", version: 1 })).toMatchObject({ ok: false, error: expect.stringContaining("incomplete") });
    const { prices: _prices, ...cut } = structuredClone(good);
    expect(_prices).toHaveLength(1);
    expect(parseBackup(cut)).toMatchObject({ ok: false, error: expect.stringContaining("prices") });
    const empty = Object.fromEntries(Object.entries(good).map(([k, v]) => [k, Array.isArray(v) ? [] : v]));
    expect(parseBackup(empty)).toMatchObject({ ok: false, error: expect.stringContaining("empty") });
  });
});
