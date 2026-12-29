import { describe, expect, it } from "vitest";
import { buildPriceInput } from "./price-entry";
import { type TagRead, needsSecondLook, tagFromResponse, tagRequest, tagToForm } from "./tag";

const none: TagRead = {
  readable: true, product_name: null, total_price: null, net_weight: null, net_weight_unit: null, unit_price: null, unit_price_per: null,
  multi_count: null, multi_price: null, size_quantity: null, size_unit: null, on_sale: false, regular_price: null,
};
const read = (r: Partial<TagRead>) => tagToForm({ ...none, ...r });

describe("weighed pack labels", () => {
  it("Costco chicken thighs: total + weight, checked against $/kg", () => {
    const r = read({ product_name: "CHICKEN THIGHS BNLS SKNLS", total_price: 23.66, net_weight: 3.2, net_weight_unit: "kg", unit_price: 7.39, unit_price_per: "kg" });
    expect(r).toMatchObject({ ok: true, form: { mode: "total", price: "23.66", amount: "3.2", amountUnit: "kg" }, warnings: [], name: "CHICKEN THIGHS BNLS SKNLS" });
    if (r.ok) {
      expect(r.summary).toBe("$23.66 for 3.2 kg ($7.39/kg)");
      expect(buildPriceInput(r.form)).toEqual({ ok: true, input: { priceCents: 2366, quantity: 3.2, unit: "kg" } });
    }
  });
  it("per lb and grams add up too", () => {
    expect(read({ total_price: 9.47, net_weight: 0.95, net_weight_unit: "kg", unit_price: 4.52, unit_price_per: "lb" })).toMatchObject({ ok: true, warnings: [] });
    expect(read({ total_price: 6.12, net_weight: 612, net_weight_unit: "g", unit_price: 1.0, unit_price_per: "100g" })).toMatchObject({ ok: true, warnings: [] });
  });
  it("flags numbers that don't add up (a misread weight or price)", () => {
    const r = read({ total_price: 23.66, net_weight: 32, net_weight_unit: "kg", unit_price: 7.39, unit_price_per: "kg" });
    expect(r.ok && r.warnings[0]).toMatch(/don't add up.*\$236\.48, not \$23\.66/);
    expect(needsSecondLook(r)).toBe(true);
  });
  it("works out an unreadable total, and says so", () => {
    const r = read({ net_weight: 1.5, net_weight_unit: "kg", unit_price: 7.39, unit_price_per: "kg" });
    expect(r).toMatchObject({ ok: true, form: { price: "11.09" } });
    expect(r.ok && r.warnings[0]).toMatch(/worked out/);
  });
  it("a reduced sticker is a sale, with the old price shown", () => {
    const r = read({ total_price: 11.83, net_weight: 3.2, net_weight_unit: "kg", on_sale: true, regular_price: 23.66 });
    expect(r).toMatchObject({ ok: true, isSale: true, form: { price: "11.83" } });
    expect(r.ok && r.summary).toBe("$11.83 for 3.2 kg, on sale (was $23.66)");
  });
});

describe("shelf tags", () => {
  it("per kg / lb with no pack weight", () => expect(read({ unit_price: 4.49, unit_price_per: "lb" })).toMatchObject({ ok: true, form: { mode: "per", price: "4.49", perUnit: "lb" } }));
  it("multi-buy", () => expect(read({ multi_count: 2, multi_price: 7, total_price: 3.5, on_sale: true })).toMatchObject({ ok: true, isSale: true, form: { mode: "multi", price: "7.00", count: "2" } }));
  it("each, with the package size", () =>
    expect(read({ total_price: 5.79, size_quantity: 454, size_unit: "g" })).toMatchObject({ ok: true, form: { mode: "each", price: "5.79" }, size: { amount: "454", unit: "g" } }));
});

describe("never a guess", () => {
  it("refuses unreadable photos", () => {
    expect(read({ readable: false })).toMatchObject({ ok: false });
    expect(tagToForm(null)).toMatchObject({ ok: false });
    expect(needsSecondLook(read({ readable: false }))).toBe(true);
  });
  it("ignores nonsense values", () => {
    const r = tagToForm({ ...none, total_price: "23.66", net_weight: -3, net_weight_unit: "stone", unit_price: 1e9, multi_count: 1.5 });
    expect(r).toMatchObject({ ok: false });
    expect(read({ total_price: 4.99, net_weight: 3, net_weight_unit: null })).toMatchObject({ ok: true, form: { mode: "each" } });
  });
});

describe("the API call", () => {
  it("forces the tool and sends the image first", () => {
    const req = tagRequest("claude-haiku-5-5", { data: "abc", mediaType: "image/jpeg" });
    expect(req.tool_choice).toEqual({ type: "tool", name: "read_label" });
    expect(req.messages[0]!.content[0]).toMatchObject({ type: "image", source: { data: "abc" } });
    expect(JSON.stringify(req)).not.toMatch(/temperature/); // rejected by API version 2026-10-21
  });
  it("reads the tool input from the reply", () => {
    expect(tagFromResponse({ content: [{ type: "text", text: "hi" }, { type: "tool_use", name: "read_label", input: { a: 1 } }] })).toEqual({ a: 1 });
    expect(tagFromResponse({ error: {} })).toBeNull();
  });
});
