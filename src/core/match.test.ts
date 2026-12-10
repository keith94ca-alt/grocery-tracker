import { describe, expect, it } from "vitest";
import { flyerKey, keywords, matchesProduct } from "./match";

describe("matchesProduct", () => {
  it.each([
    ["Extra Lean Ground Beef 454 g", "Ground Beef"],
    ["Boneless Skinless Chicken Breast 900g", "Chicken Breast"],
    ["Chicken Drumsticks", "Chicken Drumstick"],
    ["Dempster's 12 Grain Bread 600 g", "Bread"],
    ["NABOB Roast & Ground or Whole Bean Coffee", "Whole Bean Coffee"],
  ])("%s matches %s", (flyer, product) => {
    expect(matchesProduct(flyer, product)).toBe(true);
  });

  it.each([
    ["Whole Milk 4L", "Skim Milk"],
    ["Beefsteak Tomatoes", "Steak"],
    ["Chicken Burger Patties", "Ground Beef"],
  ])("%s does not match %s", (flyer, product) => {
    expect(matchesProduct(flyer, product)).toBe(false);
  });
});

describe("keywords / flyerKey", () => {
  it("drops sizes and noise", () => {
    expect(keywords("The Extra Lean Ground Beef 454 g")).toEqual(["extra", "lean", "ground", "beef"]);
  });
  it("is stable across formatting differences", () => {
    expect(flyerKey("Maple Leaf Bacon 375 g")).toBe(flyerKey("maple leaf BACON, 375g"));
    expect(flyerKey("Maple Leaf Bacon")).not.toBe(flyerKey("Maple Leaf Ham"));
  });
});
