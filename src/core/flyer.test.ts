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
  });
  it("maps the fields we keep", () => {
    const f = toFlyerItem(item({ id: 42, name: " Chicken Thighs ", merchant_name: "Sobeys", current_price: 4.49, post_price_text: "lb" }));
    expect(f).toMatchObject({ flippId: 42, name: "Chicken Thighs", storeName: "Sobeys", priceText: "$4.49/lb" });
  });
});
