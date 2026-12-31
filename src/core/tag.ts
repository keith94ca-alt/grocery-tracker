/**
 * Reading a price label from a photo: the barcode and OCR on our own server
 * (`labelToResult`), or Claude reading the numbers printed on the label
 * (`TagRead`, only with an API key); everything here is plain checking and mapping, so a
 * misread shows up as a warning instead of a wrong price. The form is only
 * filled in: saving is always the person's tap.
 */
import type { LabelOutcome } from "./label-read";
import { type EntryForm, MAX_PRICE_CENTS, type PerUnit } from "./price-entry";
import { type UnitCode, toBase } from "./units";

const WEIGHT_UNITS = ["kg", "g", "lb", "oz"] as const;
const SIZE_UNITS = ["kg", "g", "lb", "oz", "L", "mL"] as const;
const PER = ["kg", "lb", "100g", "each"] as const;

/** What the model reports, as printed on the label. Every field may be null: unreadable is never guessed. */
export interface TagRead {
  readable: boolean;
  product_name: string | null;
  /** weighed pack: the total to pay for this pack. Shelf tag: the price of one. */
  total_price: number | null;
  net_weight: number | null;
  net_weight_unit: (typeof WEIGHT_UNITS)[number] | null;
  unit_price: number | null;
  unit_price_per: (typeof PER)[number] | null;
  multi_count: number | null;
  multi_price: number | null;
  /** package size printed on a shelf tag ("454 g") */
  size_quantity: number | null;
  size_unit: (typeof SIZE_UNITS)[number] | null;
  on_sale: boolean;
  regular_price: number | null;
}

/** JSON schema for the tool Claude fills in. */
export const TAG_SCHEMA = {
  type: "object",
  properties: {
    readable: { type: "boolean", description: "false if this isn't a price label, or it's too blurry or cut off to read the price" },
    product_name: { type: ["string", "null"], description: "the product as printed, e.g. CHICKEN THIGHS BONELESS SKINLESS" },
    total_price: { type: ["number", "null"], description: "dollars. Weighed pack: the TOTAL price to pay for this pack. Shelf tag: the price of one" },
    net_weight: { type: ["number", "null"], description: "weighed pack: the net weight as printed" },
    net_weight_unit: { type: ["string", "null"], enum: [...WEIGHT_UNITS, null] },
    unit_price: { type: ["number", "null"], description: "dollars per unit_price_per, e.g. 7.39 for $7.39/kg" },
    unit_price_per: { type: ["string", "null"], enum: [...PER, null] },
    multi_count: { type: ["integer", "null"], description: "multi-buy: the 2 in 2/$7" },
    multi_price: { type: ["number", "null"], description: "multi-buy: the 7 in 2/$7" },
    size_quantity: { type: ["number", "null"], description: "shelf tag: package size, e.g. 454 for 454 g" },
    size_unit: { type: ["string", "null"], enum: [...SIZE_UNITS, null] },
    on_sale: { type: "boolean", description: "sale, special, clearance, rollback or 'save' tag, or a reduced-price sticker" },
    regular_price: { type: ["number", "null"], description: "the regular or crossed-out price, if shown" },
  },
  required: [
    "readable", "product_name", "total_price", "net_weight", "net_weight_unit", "unit_price", "unit_price_per",
    "multi_count", "multi_price", "size_quantity", "size_unit", "on_sale", "regular_price",
  ],
  additionalProperties: false,
} as const;

export const TAG_PROMPT = `This is a photo of a price label in a Canadian grocery store: usually a weighed meat, deli or produce pack label (net weight, price per kg or lb, total price), sometimes a shelf tag. Call read_label with what is printed on it.

- Only use numbers you can actually read on the label. Use null for anything missing, cut off or blurry. Never estimate.
- Prices in dollars, e.g. 23.66.
- Weighed pack: total_price is the total to pay for this pack, net_weight its weight. When the label shows both metric and imperial, give the kg or g weight and the price per kg.
- A reduced-price sticker on the pack: total_price is the new price to pay, on_sale is true and regular_price is the old price.
- Shelf tag: "2/$7" or "2 for $7" means multi_count 2 and multi_price 7. A price per kg or lb with no pack weight goes in unit_price. The small "unit price per 100 g" line is not the price.
- readable is false if this isn't a price label or the price can't be read.`;

export type TagResult =
  | {
      ok: true;
      form: EntryForm;
      /** size of one, for an "each" price */
      size: { amount: string; unit: UnitCode } | null;
      isSale: boolean;
      name: string | null;
      /** what was read, in words: "$23.66 for 3.2 kg ($7.39/kg)" */
      summary: string;
      /** things to check before saving */
      warnings: string[];
      /** how it was worked out, nothing wrong */
      notes?: string[];
      /** the total was read but this wasn't: the person types it */
      missing?: "weight";
      /** the store's item number from the barcode ("55501") */
      code?: string | null;
      /** what that item number was saved as last time */
      known?: { productName: string; storeName: string } | null;
    }
  | { ok: false; error: string };

const PER_TEXT = { kg: "/kg", lb: "/lb", "100g": "/100 g" } as const;

/** The barcode + OCR reading as a filled-in form. */
export function labelToResult(o: LabelOutcome): TagResult {
  if (o.kind === "none") return { ok: false, error: "Couldn't read this label. Type the price and weight in." };
  const warnings = o.discount ? ["There's a discount sticker on it: check this is the price you paid."] : [];
  if (o.kind === "total-only") {
    return {
      ok: true,
      form: { mode: "total", price: (o.totalCents / 100).toFixed(2), amount: "", amountUnit: "kg" },
      size: null,
      isSale: o.discount,
      name: null,
      summary: `${dollars(o.totalCents)} from the barcode`,
      warnings,
      missing: "weight",
    };
  }
  const r = o.read;
  const weight = String(Number(r.weight.toFixed(3)));
  const unitPrice = r.unitCents !== null && r.per ? ` (${dollars(r.unitCents)}${PER_TEXT[r.per]})` : "";
  return {
    ok: true,
    form: { mode: "total", price: (r.totalCents / 100).toFixed(2), amount: weight, amountUnit: r.weightUnit },
    size: null,
    isSale: o.discount,
    name: null,
    summary: `${dollars(r.totalCents)} for ${weight} ${r.weightUnit}${unitPrice}`,
    warnings,
    notes:
      r.how === "from-price"
        ? ["The weight wasn't readable, so it's worked out from the total and the price per kg."]
        : r.how === "from-weight"
          ? ["The price per kg wasn't readable, so it's worked out from the total and the weight."]
          : [],
  };
}

const money = (v: unknown): number | null => {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return null;
  const cents = Math.round(v * 100);
  return cents <= MAX_PRICE_CENTS ? cents : null;
};
const positive = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : null);
const oneOf = <T extends string>(v: unknown, options: readonly T[]): T | null => (options.includes(v as T) ? (v as T) : null);
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const num = (n: number) => String(Number(n.toFixed(3)));
const PER_LABEL: Record<(typeof PER)[number], string> = { kg: "/kg", lb: "/lb", "100g": "/100 g", each: " each" };

/** Cents a unit price comes to for a weight, or null when they can't be related. */
function priceFor(unitCents: number, per: (typeof PER)[number], weight: number, unit: UnitCode): number | null {
  const grams = toBase(weight, unit);
  if (per === "kg") return (unitCents * grams) / 1000;
  if (per === "100g") return (unitCents * grams) / 100;
  if (per === "lb") return (unitCents * grams) / toBase(1, "lb");
  return null;
}

/** Turn what was read into a filled-in log form, plus what to double-check. */
export function tagToForm(raw: unknown): TagResult {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<Record<keyof TagRead, unknown>>;
  const total = money(r.total_price);
  const unit = money(r.unit_price);
  const per = oneOf(r.unit_price_per, PER);
  const weight = positive(r.net_weight, 100_000);
  const weightUnit = oneOf(r.net_weight_unit, WEIGHT_UNITS);
  const multiCount = typeof r.multi_count === "number" && Number.isInteger(r.multi_count) && r.multi_count >= 2 && r.multi_count <= 99 ? r.multi_count : null;
  const multiPrice = money(r.multi_price);
  const sizeQty = positive(r.size_quantity, 100_000);
  const sizeUnit = oneOf(r.size_unit, SIZE_UNITS);
  const isSale = r.on_sale === true;
  const name = typeof r.product_name === "string" && r.product_name.trim() ? r.product_name.trim().slice(0, 100) : null;
  const warnings: string[] = [];
  const regular = money(r.regular_price);
  const ok = (form: EntryForm, summary: string, size: { amount: string; unit: UnitCode } | null = null): TagResult => ({
    ok: true,
    form,
    size,
    isSale,
    name,
    summary: `${summary}${isSale ? ", on sale" : ""}${regular && isSale ? ` (was ${dollars(regular)})` : ""}`,
    warnings,
  });

  if (r.readable === false && total === null && unit === null && multiPrice === null) {
    return { ok: false, error: "Couldn't read a price on that photo. Try again closer, with the label flat and in focus." };
  }

  // A weighed pack: the total to pay and the weight. The unit price is the check.
  const weighed = weight !== null && weightUnit !== null && per !== "each";
  if (weighed && (total !== null || (unit !== null && per !== null))) {
    const worked = unit !== null && per !== null ? priceFor(unit, per, weight, weightUnit) : null;
    let pay = total;
    if (pay === null) {
      pay = Math.round(worked!);
      warnings.push(`The total wasn't readable, so it's worked out from ${dollars(unit!)}${PER_LABEL[per!]} × ${num(weight)} ${weightUnit}. Check it against the label.`);
    } else if (worked !== null && Math.abs(worked - pay) > Math.max(2, pay * 0.01)) {
      warnings.push(`The numbers read don't add up: ${dollars(unit!)}${PER_LABEL[per!]} × ${num(weight)} ${weightUnit} is ${dollars(Math.round(worked))}, not ${dollars(pay)}. Check the price and weight.`);
    }
    const form: EntryForm = { mode: "total", price: (pay / 100).toFixed(2), amount: num(weight), amountUnit: weightUnit };
    return ok(form, `${dollars(pay)} for ${num(weight)} ${weightUnit}${unit !== null && per ? ` (${dollars(unit)}${PER_LABEL[per]})` : ""}`);
  }

  if (multiCount !== null && multiPrice !== null) {
    return ok({ mode: "multi", price: (multiPrice / 100).toFixed(2), count: String(multiCount) }, `${multiCount} for ${dollars(multiPrice)}`);
  }

  // A shelf price per kg / lb / 100 g.
  if (unit !== null && per !== null && per !== "each" && total === null) {
    const perUnit: PerUnit = per;
    return ok({ mode: "per", price: (unit / 100).toFixed(2), perUnit }, `${dollars(unit)}${PER_LABEL[per]}`);
  }

  const each = total ?? (per === "each" ? unit : null);
  if (each !== null) {
    const size = sizeQty !== null && sizeUnit !== null ? { amount: num(sizeQty), unit: sizeUnit } : null;
    if (weight !== null && weightUnit === null) warnings.push("A weight was read without its unit, so it's left out.");
    return ok({ mode: "each", price: (each / 100).toFixed(2) }, `${dollars(each)} each${size ? ` for ${size.amount} ${size.unit}` : ""}`, size);
  }

  return { ok: false, error: "Couldn't read a price on that photo. Try again closer, with the label flat and in focus." };
}

/** Worth asking the stronger model: nothing usable, or the label's own numbers disagree. */
export function needsSecondLook(result: TagResult): boolean {
  return !result.ok || result.warnings.length > 0;
}

/** The Messages API request for one label photo. */
export function tagRequest(model: string, image: { data: string; mediaType: string }) {
  return {
    model,
    max_tokens: 1024,
    tools: [{ name: "read_label", description: "Report what is printed on the price label.", input_schema: TAG_SCHEMA }],
    tool_choice: { type: "tool", name: "read_label" },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } },
          { type: "text", text: TAG_PROMPT },
        ],
      },
    ],
  };
}

/** The tool input from a Messages API reply, or null. */
export function tagFromResponse(body: unknown): unknown {
  const content = (body as { content?: unknown })?.content;
  if (!Array.isArray(content)) return null;
  const call = content.find((b) => b && typeof b === "object" && b.type === "tool_use" && b.name === "read_label");
  return call?.input ?? null;
}
