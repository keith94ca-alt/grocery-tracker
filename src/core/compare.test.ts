import { describe, expect, it } from "vitest";
import { compareStores, dominantKind } from "./compare";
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

describe("compareStores", () => {
  const c = compareStores(lamb)!;
  it("compares per kg, cheapest store first", () => {
    expect(c.kind).toBe("mass");
    expect(c.stores.map((s) => s.storeName)).toEqual(["FreshCo", "Food Basics", "Real Canadian Superstore", "Loblaws", "Zehrs", "Sobeys", "Longos"]);
    expect(Math.round(c.stores[0]!.price.centsPerCanonical)).toBe(1089); // $10.89/kg
    expect(c.stores[0]!.vsCheapest).toBe(0);
    expect(Math.round(c.stores[1]!.vsCheapest * 100)).toBe(19);
  });
  it("keeps one row per store (its best) and lists what can't be compared", () => {
    expect(c.stores.filter((s) => s.storeName === "Longos")).toHaveLength(1);
    expect(c.notComparable.map((i) => i.name)).toEqual(["LEG OF LAMB TRADITIONAL MEAL KIT"]);
  });
  it("can be forced to a unit", () => {
    const e = compareStores(lamb, "count")!;
    expect(e.stores.map((s) => s.storeName)).toEqual(["Longos"]);
    expect(e.notComparable).toHaveLength(7);
  });
  it("handles nothing", () => {
    expect(compareStores([])).toBeNull();
    expect(dominantKind([])).toBeNull();
  });
});
