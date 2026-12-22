import { describe, expect, it } from "vitest";
import { compareItems, dominantKind, nextStore } from "./compare";
import { normalize } from "./prices";

const lb = (store: string, cents: number, name = "Lamb Leg") => ({ storeName: store, name, price: normalize({ priceCents: cents, quantity: 1, unit: "lb" }) });
const each = (store: string, cents: number, name: string) => ({ storeName: store, name, price: normalize({ priceCents: cents, quantity: 1, unit: "each" }) });

// "lamb leg" around L7L 7J5, week of Dec 10 2026
const lamb = [
  lb("FreshCo", 494, "Thomas Farms Short Cut Lamb Leg Frozen"),
  lb("Food Basics", 586),
  lb("Sobeys", 1299, "Boneless Lamb Leg"),
  lb("Zehrs", 700),
  lb("Loblaws", 700),
  lb("Longos", 1699),
  lb("Real Canadian Superstore", 699),
  each("Longos", 17499, "LEG OF LAMB TRADITIONAL MEAL KIT"),
];

describe("compareItems", () => {
  const c = compareItems(lamb)!;
  it("compares per kg, cheapest first", () => {
    expect(c.kind).toBe("mass");
    expect(c.rows.map((s) => s.storeName)).toEqual(["FreshCo", "Food Basics", "Real Canadian Superstore", "Loblaws", "Zehrs", "Sobeys", "Longos"]);
    expect(Math.round(c.rows[0]!.price.centsPerCanonical)).toBe(1089); // $10.89/kg
    expect(c.rows[0]!.vsCheapest).toBe(0);
    expect(Math.round(c.rows[1]!.vsCheapest * 100)).toBe(19);
    expect(c.storeCount).toBe(7);
  });
  it("lists what can't be compared that way", () => {
    expect(c.notComparable.map((i) => i.name)).toEqual(["LEG OF LAMB TRADITIONAL MEAL KIT"]);
  });
  it("keeps every item of a store (bone-in and boneless both show)", () => {
    const two = compareItems([lb("Sobeys", 1299, "Boneless Lamb Leg"), lb("Sobeys", 799, "Bone-in Lamb Leg"), lb("Metro", 899)])!;
    expect(two.rows.map((r) => `${r.storeName} ${r.item.name}`)).toEqual(["Sobeys Bone-in Lamb Leg", "Metro Lamb Leg", "Sobeys Boneless Lamb Leg"]);
    expect(two.storeCount).toBe(2);
    expect(nextStore(two)?.storeName).toBe("Metro");
  });
  it("next store is null when only one store has it", () => {
    expect(nextStore(compareItems([lb("Sobeys", 1299), lb("Sobeys", 799)])!)).toBeNull();
  });
  it("can be forced to a unit", () => {
    const e = compareItems(lamb, "count")!;
    expect(e.rows.map((s) => s.storeName)).toEqual(["Longos"]);
    expect(e.notComparable).toHaveLength(7);
  });
  it("handles nothing", () => {
    expect(compareItems([])).toBeNull();
    expect(dominantKind([])).toBeNull();
  });
});

describe("packs of unknown size", () => {
  const each = (storeName: string, c: number) => ({ storeName, price: { kind: "count" as const, centsPerCanonical: c }, sizeKnown: false });
  const perKg = { storeName: "Longos", price: { kind: "mass" as const, centsPerCanonical: 2643 }, sizeKnown: true };
  it("can't be 'cheapest' when a flyer states a real unit price", () => {
    const c = compareItems([each("Superstore", 1000), each("Superstore", 1700), perKg])!;
    expect(c.kind).toBe("mass");
    expect(c.rows.map((r) => r.storeName)).toEqual(["Longos"]);
    expect(c.notComparable).toHaveLength(2);
  });
  it("are still listed per item when that's all there is", () => {
    expect(compareItems([each("A", 1000), each("B", 900)])!.rows.map((r) => r.storeName)).toEqual(["B", "A"]);
  });
});
