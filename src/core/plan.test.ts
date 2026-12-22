import { describe, expect, it } from "vitest";
import { buildPlan } from "./plan";

describe("buildPlan", () => {
  it("splits the list into specials, usual stores and unknowns", () => {
    const plan = buildPlan([
      { name: "Chicken breast", special: { storeName: "FreshCo", verdict: "good", delta: -0.48 }, usualStore: "Costco" },
      { name: "Drumsticks", special: { storeName: "T&T", verdict: "good", delta: -0.37 }, usualStore: "Costco" },
      { name: "Thighs", special: { storeName: "Sobeys", verdict: "skip", delta: 0.34 }, usualStore: "Costco" },
      { name: "Butter", special: null, usualStore: "Costco" },
      { name: "Bananas", special: { storeName: "FreshCo", verdict: "good", delta: -0.1 }, usualStore: null },
      { name: "Bread", special: { storeName: "Sobeys", verdict: "new", delta: null }, usualStore: null },
      { name: "Yogurt", special: null, usualStore: null },
    ]);
    expect(plan.specials.map((s) => [s.storeName, s.items.map((i) => i.name)])).toEqual([
      ["FreshCo", ["Chicken breast", "Bananas"]],
      ["T&T", ["Drumsticks"]],
      ["Sobeys", ["Bread"]],
    ]);
    expect(plan.usual).toEqual([{ storeName: "Costco", items: [{ name: "Thighs", delta: null }, { name: "Butter", delta: null }] }]);
    expect(plan.unknown).toEqual(["Yogurt"]);
  });
  it("ties go to the bigger saving", () => {
    const plan = buildPlan([
      { name: "A", special: { storeName: "Metro", verdict: "good", delta: -0.1 }, usualStore: null },
      { name: "B", special: { storeName: "Zehrs", verdict: "good", delta: -0.4 }, usualStore: null },
    ]);
    expect(plan.specials[0]!.storeName).toBe("Zehrs");
  });
});
