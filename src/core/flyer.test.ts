import { describe, expect, it } from "vitest";
import { formatUnitPrice } from "./prices";
import { flyerPriceText, parseFlyerPrice, parseSizeFromName, toFlyerItem, type RawFlippItem } from "./flyer";

const item = (over: Partial<RawFlippItem>): RawFlippItem => ({ id: 1, name: "Thing", current_price: 4.99, ...over });
const perCanonical = (raw: RawFlippItem) => {
  const f = toFlyerItem(raw);
  return f ? formatUnitPrice(f.normalized).primary : null;
};

describe("parseFlyerPrice", () => {
  it("per-lb tag", () => {
    const p = parseFlyerPrice(item({ name: "Chicken Thighs", current_price: 4.49, post_price_text: "LB" }));
    expect(p).toEqual({ input: { priceCents: 449, quantity: 1, unit: "lb" }, source: "per-unit", sizeKnown: true });
  });

  it("explicit per-unit price beats a size in the name", () => {
    const p = parseFlyerPrice(item({ name: "Chicken Thighs Family Pack 2 kg", current_price: 4.49, post_price_text: "/lb" }));
    expect(p?.input).toEqual({ priceCents: 449, quantity: 1, unit: "lb" });
  });

  it("per 100 mL is not per litre (v1 bug)", () => {
    expect(perCanonical(item({ current_price: 1.99, post_price_text: "/100ml" }))).toBe("$19.90/L");
    expect(perCanonical(item({ current_price: 1.99, post_price_text: "/100 mL" }))).toBe("$19.90/L");
    expect(perCanonical(item({ current_price: 0.95, post_price_text: "/100 g" }))).toBe("$9.50/kg");
  });

  it("size in the name", () => {
    expect(perCanonical(item({ name: "Extra Lean Ground Beef 454 g", current_price: 5.99 }))).toBe("$13.19/kg");
    expect(perCanonical(item({ name: "Coca-Cola 12 x 355 mL", current_price: 7.99 }))).toBe("$1.88/L");
    expect(parseSizeFromName("Yogurt 4x95/100 g")).toEqual({ quantity: 380, unit: "g" });
  });

  it("EACH with a size in the name uses the size", () => {
    expect(perCanonical(item({ name: "Salted Butter 454 g", current_price: 5.99, post_price_text: "EACH" }))).toBe(
      "$13.19/kg",
    );
  });

  it("multi-buys", () => {
    expect(parseFlyerPrice(item({ name: "Pepsi 2 L", current_price: 7, pre_price_text: "2/" }))?.input).toEqual({
      priceCents: 700,
      quantity: 4,
      unit: "L",
    });
    const noSize = parseFlyerPrice(item({ name: "Bagels", current_price: 5, pre_price_text: "2/" }));
    expect(noSize).toEqual({ input: { priceCents: 500, quantity: 2, unit: "each" }, source: "multi-buy", sizeKnown: false });
  });

  it("does not guess at ranges or words that look like units", () => {
    expect(parseFlyerPrice(item({ name: "Chicken, selected varieties 350-454 g" }))?.sizeKnown).toBe(false);
    expect(parseFlyerPrice(item({ name: "Dempster's 5 Grain Bread" }))?.source).toBe("item");
  });

  it("real Flipp formats (Burlington, Dec 2026)", () => {
    // per-kg price printed in post_price_text; current_price is per lb
    expect(parseFlyerPrice(item({ name: "MEDIUM GROUND BEEF", current_price: 5.88, post_price_text: "12.96/KG" }))?.input).toEqual({
      priceCents: 1296,
      quantity: 1,
      unit: "kg",
    });
    expect(perCanonical(item({ name: "CHICKEN THIGHS", current_price: 6.44, post_price_text: "lb $14.20/kg" }))).toBe("$14.20/kg");
    expect(parseFlyerPrice(item({ current_price: 4.88, post_price_text: "/lb or ea." }))?.input.unit).toBe("lb");
    expect(parseFlyerPrice(item({ name: "Cereal", current_price: 7, pre_price_text: "Buy 2 for" }))?.input).toEqual({
      priceCents: 700,
      quantity: 2,
      unit: "each",
    });
    expect(parseSizeFromName("BURNBRAE FARMS WHITE EGGS (EXTRA LARGE), 12pcs")).toEqual({ quantity: 12, unit: "each" });
    expect(parseSizeFromName("GENERAL MILLS FAMILY SIZE CEREAL, 317-778 G")).toBeNull();
    expect(parseSizeFromName("MILK 2 GO MILK, 6X200ML")).toEqual({ quantity: 1200, unit: "mL" });
    expect(parseSizeFromName("Springvale Beef Strip Loin Steaks 290 g (0.64 lb) x 10 pack")).toEqual({ quantity: 2900, unit: "g" });
    expect(parseSizeFromName("Kirkland Signature Chicken Breast Canned, 6 × 354 g")).toEqual({ quantity: 2124, unit: "g" });
    expect(parseSizeFromName("Sparkling water 355 mL x 12")).toEqual({ quantity: 4260, unit: "mL" });
    expect(parseFlyerPrice(item({ name: "Ground Beef", current_price: 6.99, post_price_text: "/pkg" }))?.source).toBe("item");
  });

  it("keeps the flyer's regular price when it's higher than the sale price", () => {
    expect(toFlyerItem(item({ current_price: 3.47, original_price: 4.87 }))?.regularCents).toBe(487);
    expect(toFlyerItem(item({ current_price: 3.47, original_price: null }))?.regularCents).toBeNull();
    expect(toFlyerItem(item({ current_price: 3.47, original_price: 3.47 }))?.regularCents).toBeNull();
    // multi-buy: Flipp's regular price is for one (Btrust "2/$3, SAVE 57%")
    expect(toFlyerItem(item({ current_price: 3, pre_price_text: "2/", original_price: 3.5, sale_story: "SAVE 57%" }))?.regularCents).toBe(700);
  });

  it("multi-buy regular prices: never times the litres or grams, never a guess", () => {
    const pepsi = item({ name: "COCA-COLA, CANADA DRY OR PEPSI SOFT DRINKS 2 L", current_price: 7, pre_price_text: "2/", post_price_text: "or $4.29 ea.", original_price: 8.58 });
    expect(toFlyerItem(pepsi)).toMatchObject({ regularCents: 858, multiBuy: 2 });
    const bacon = item({ name: "CARVER'S CHOICE BACON, 375 G", current_price: 10, pre_price_text: "3/", post_price_text: "less than 3, $5.99 ea", original_price: 17.97 });
    expect(toFlyerItem(bacon)).toMatchObject({ regularCents: 1797, multiBuy: 3 });
    // could be for one or for both: say nothing
    expect(toFlyerItem(item({ current_price: 6, pre_price_text: "2 FOR", original_price: 7.98 }))?.regularCents).toBeNull();
    // less than the deal, so it's the price of one
    expect(toFlyerItem(item({ current_price: 7, pre_price_text: "2/", original_price: 4.49 }))?.regularCents).toBe(898);
    // nonsense from the feed
    expect(toFlyerItem(item({ current_price: 39.98, pre_price_text: "2 for", original_price: 599.98 }))?.regularCents).toBeNull();
  });

  it("only trusts a name that states one size (Burlington, Dec 2026)", () => {
    expect(parseSizeFromName("SUFRA® HALAL CHICKEN DRUMSTICKS OR THIGHS, UP TO 1.575 KG")).toBeNull();
    expect(parseSizeFromName("MAPLE LEAF® NATURAL BACON OR READY CRISP® BACON, 65G-375G")).toBeNull();
    expect(parseSizeFromName("TIDE 2.15L-3.4L or GAIN 4.25L Laundry Detergent")).toBeNull();
    expect(parseSizeFromName("DAIRYLAND AEROSOL WHIPPED CREAM (225g) or PC EGG NOG (1L)")).toBeNull();
    expect(parseSizeFromName("COCA-COLA, OR PEPSI SOFT DRINKS, 24X355 ML OR FUZE ICED TEA, 20X341 ML")).toBeNull();
    expect(parseSizeFromName("KETTLE BRAND, 156/198 g")).toBeNull();
    expect(parseSizeFromName("BRAZILIAN CHICKEN WINGS, 8-10/LB, 18.14 KG")).toEqual({ quantity: 18.14, unit: "kg" });
    expect(parseSizeFromName("OCEAN SPRAY SPARKLING CRANBERRY JUICE, 6X340 ML")).toEqual({ quantity: 2040, unit: "mL" });
    expect(parseSizeFromName("Ratchet strap 1,200 lb")).toEqual({ quantity: 1200, unit: "lb" });
  });

  it("a pack size before the price wins over the piece size in the name", () => {
    expect(perCanonical(item({ name: "CHICKEN NUGGETS 20G", current_price: 34.98, pre_price_text: "4 kg", post_price_text: "/each" }))).toBe("$8.75/kg");
  });

  it("skips items with no real price", () => {
    expect(parseFlyerPrice(item({ current_price: null }))).toBeNull();
    expect(parseFlyerPrice(item({ current_price: 0 }))).toBeNull();
    expect(parseFlyerPrice(item({ current_price: "3.49" }))?.input.priceCents).toBe(349);
  });
});

describe("flyerPriceText / toFlyerItem", () => {
  it("shows the price as printed", () => {
    expect(flyerPriceText(item({ current_price: 4.49, post_price_text: "LB" }))).toBe("$4.49/lb");
    expect(flyerPriceText(item({ current_price: 7, pre_price_text: "2/" }))).toBe("2/$7.00");
    expect(flyerPriceText(item({ current_price: 5.99 }))).toBe("$5.99");
    expect(flyerPriceText(item({ current_price: 5.88, post_price_text: "12.96/KG" }))).toBe("$5.88 ($12.96/kg)");
    expect(flyerPriceText(item({ current_price: 42.98, post_price_text: "Case" }))).toBe("$42.98 case");
    expect(flyerPriceText(item({ current_price: 3.99, pre_price_text: "Scene+ Member Pricing" }))).toBe("Scene+ Member Pricing $3.99");
    expect(flyerPriceText(item({ current_price: 6.44, post_price_text: "lb $14.20/kg" }))).toBe("$6.44/lb ($14.20/kg)");
    expect(flyerPriceText(item({ current_price: 4.88, post_price_text: "/lb or ea." }))).toBe("$4.88/lb or ea.");
    expect(flyerPriceText(item({ current_price: 7, pre_price_text: "2/" }))).toBe("2/$7.00");
  });
  it("maps the fields we keep", () => {
    const f = toFlyerItem(item({ id: 42, name: " Chicken Thighs ", merchant_name: "Sobeys", current_price: 4.49, post_price_text: "lb" }));
    expect(f).toMatchObject({ flippId: 42, name: "Chicken Thighs", storeName: "Sobeys", priceText: "$4.49/lb" });
  });
});
