import { describe, expect, it } from "vitest";
import { bestProductFor, sortByUnitPrice } from "./flyer-search";

const products = [
  { id: 1, name: "Chicken Thighs" },
  { id: 2, name: "Chicken Breast" },
  { id: 3, name: "Chicken" },
  { id: 4, name: "Salted Butter" },
];
const none = () => undefined;

describe("bestProductFor", () => {
  it("prefers the most specific matching item", () => {
    expect(bestProductFor("Fresh AIR-CHILLED Bone-In Chicken Thighs", "k", products, none)?.id).toBe(1);
    expect(bestProductFor("Gay Lea Butter Salted or Unsalted 454 g", "k", products, none)?.id).toBe(4);
  });
  it("prefers the item that was searched for", () => {
    expect(bestProductFor("Chicken Thighs and Breasts Family Pack", "k", products, none, "chicken breast")?.id).toBe(2);
  });
  it("respects 'not this item' and confirmed matches", () => {
    const rejected = (id: number) => (id === 1 ? "rejected" : undefined);
    expect(bestProductFor("Chicken Thighs", "k", products, rejected)?.id).toBe(3);
    const confirmed = (id: number) => (id === 4 ? "confirmed" : undefined);
    expect(bestProductFor("Irish Dairy Spread", "k", products, confirmed)?.id).toBe(4);
  });
  it("returns null when nothing matches", () => {
    expect(bestProductFor("Princess Auto Socket Set", "k", products, none)).toBeNull();
  });
});

describe("sortByUnitPrice", () => {
  it("groups by the most common pricing, then cheapest first", () => {
    const r = sortByUnitPrice([
      { id: "a", price: { kind: "count" as const, centsPerCanonical: 300 } },
      { id: "b", price: { kind: "mass" as const, centsPerCanonical: 1420 } },
      { id: "c", price: { kind: "mass" as const, centsPerCanonical: 990 } },
      { id: "d", price: { kind: "count" as const, centsPerCanonical: 100 } },
      { id: "e", price: { kind: "mass" as const, centsPerCanonical: 1982 } },
    ]);
    expect(r.map((x) => x.id)).toEqual(["c", "b", "e", "d", "a"]);
  });
});
