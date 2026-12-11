import { describe, expect, it } from "vitest";
import { flyerKey, keywords, matchesProduct } from "./match";

describe("matchesProduct", () => {
  it.each([
    ["Extra Lean Ground Beef 454 g", "Ground Beef"],
    ["Boneless Skinless Chicken Breast 900g", "Chicken Breast"],
    ["Chicken Drumsticks", "Chicken Drumstick"],
    ["Dempster's 12 Grain Bread 600 g", "Bread"],
    ["NABOB Roast & Ground or Whole Bean Coffee", "Whole Bean Coffee"],
    // Long marketing names seen in Burlington flyers (Dec 2026)
    ["MAPLE LEAF PRIME RAISED WITHOUT ANTIBIOTICS FRESH BONELESS SKINLESS CHICKEN BREAST VALUE PACK", "Chicken Breast"],
    ["PRIME, MINA HALAL, FRESH FROM THE FARM OR ZABIHA HALAL FRESH BONELESS SKINLESS CHICKEN BREAST FAMILY PACK", "Chicken Breast"],
    ["PRIME RAISED WITHOUT ANTIBIOTICS FRESH CHICKEN DRUMSTICKS FAMILY PACK", "Chicken Drumsticks"],
    ["Maple Leaf Prime Raised Without Antibiotics Boneless Skinless Chicken Breasts or Thighs", "Chicken Thighs"],
    ["Maple Leaf Prime Raised Without Antibiotics Boneless Skinless Chicken Breasts or Thighs", "Chicken Breast"],
    ["8 Acres Grass Fed & Grass Finished Extra Lean Ground Beef", "Lean Ground Beef"],
  ])("%s matches %s", (flyer, product) => {
    expect(matchesProduct(flyer, product)).toBe(true);
  });

  it.each([
    ["Whole Milk 4L", "Skim Milk"],
    ["Beefsteak Tomatoes", "Steak"],
    ["Chicken Burger Patties", "Ground Beef"],
    // Every word is there, but not as the product
    ["PC CHOCOLATE SALTED Caramels (158g), WONDERFUL COPENHAGEN BUTTER COOKIES TIN (454g) or TOFFIFEE HOLIDAY BOX", "Salted Butter"],
    ["PC® TOO GOOD TO BE WINGS® OR CHICKEN BITES, 700-800 G", "Chicken Wings"],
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
