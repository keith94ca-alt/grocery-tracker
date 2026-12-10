import { describe, expect, it } from "vitest";
import { categoryOrder, guessCategory } from "./categories";

describe("guessCategory", () => {
  it.each([
    ["Chicken Thighs", "Meat"],
    ["Lean Ground Beef", "Meat"],
    ["Salted Butter", "Dairy"],
    ["peanut butter", "Pantry"],
    ["ice cream", "Frozen"],
    ["12 Grain Bread", "Bakery"],
    ["Sweet potato", "Produce"],
    ["coca-cola", "Beverages"],
    ["cranberry juice", "Beverages"],
    ["plain yogurt", "Dairy"],
    ["Eggs", "Dairy"],
    ["pixel buds", "Other"],
    ["shampoo", "Personal Care"],
  ])("%s -> %s", (name, cat) => {
    expect(guessCategory(name)).toBe(cat);
  });
  it("doesn't match inside other words", () => {
    expect(guessCategory("graham crackers")).toBe("Pantry"); // not "ham"
    expect(guessCategory("Shampoo")).toBe("Personal Care");
  });
  it("orders categories like a store walk, Other last", () => {
    expect(categoryOrder("Produce")).toBeLessThan(categoryOrder("Meat"));
    expect(categoryOrder("Other")).toBeGreaterThan(categoryOrder("Personal Care"));
    expect(categoryOrder("Weird")).toBeGreaterThan(categoryOrder("Other"));
  });
});
