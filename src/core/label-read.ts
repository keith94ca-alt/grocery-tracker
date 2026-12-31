/**
 * Reading a weighed-pack label (meat, deli) without AI: the barcode and plain
 * OCR text, checked with arithmetic. A label prints three numbers that must
 * agree: price per kg x weight = total. Anything that doesn't add up is
 * refused, so a misread becomes "type it in", never a wrong price.
 */

// ---------- the in-store barcode ----------

export interface PriceBarcode {
  /** the store's item number, the same on every pack of that item ("55501") */
  item: string;
  /** total in cents, when the code's own price check digit confirms it */
  cents: number | null;
  /** possible totals when the layout isn't confirmed: only trusted if the label prints one of them */
  maybeCents: number[];
}

// GS1 price check digit weightings
const W2M = [0, 2, 4, 6, 8, 9, 1, 3, 5, 7];
const W5M = [0, 5, 9, 4, 8, 3, 7, 2, 6, 1];

/**
 * A Canadian in-store barcode: UPC-A "2 IIIII C PPPP K" (item number, price
 * check digit, total in cents, check digit), also read as EAN-13 "02...".
 * Null for ordinary product barcodes.
 */
export function parsePriceBarcode(text: string): PriceBarcode | null {
  let d = text.replace(/\D/g, "");
  if (d.length === 13 && d[0] === "0") d = d.slice(1);
  if (d.length !== 12 || d[0] !== "2") return null;
  const sum = [...d.slice(0, 11)].reduce((s, c, i) => s + Number(c) * (i % 2 === 0 ? 3 : 1), 0);
  if ((10 - (sum % 10)) % 10 !== Number(d[11])) return null;
  const p = d.slice(7, 11).split("").map(Number) as [number, number, number, number];
  const priceCheck = ((W2M[p[0]]! + W2M[p[1]]! + ((p[2] * 3) % 10) + W5M[p[3]]!) * 3) % 10;
  const four = Number(d.slice(7, 11));
  if (priceCheck === Number(d[6])) return { item: d.slice(1, 6), cents: four > 0 ? four : null, maybeCents: [] };
  // Another layout: 4 or 5 price digits, no price check. Only a hint.
  return { item: d.slice(1, 6), cents: null, maybeCents: [four, Number(d.slice(6, 11))].filter((c) => c > 0) };
}

// ---------- numbers in OCR text ----------

interface Variant {
  value: number;
  decimals: number;
  /** a guess was needed (decimal point put back, "$" read as 5) */
  cost: number;
  dollar?: boolean;
}

export interface LabelNumber {
  raw: string;
  /** position in the cleaned text */
  at: number;
  dollar: boolean;
  /** "$7.69/kg", or "$/kg  $7.69" with the heading just before it */
  per: "kg" | "lb" | "100g" | null;
  /** "1.972kg", "1.05 lb" */
  unit: "kg" | "lb" | "g" | null;
  /** "@ $8.06" */
  atSign: boolean;
  variants: Variant[];
}

/** Characters Tesseract confuses with digits, fixed only inside number-like runs. */
export function fixDigits(text: string): string {
  return text
    .replace(/(?<=\d)[Oo](?=[\d.,])|(?<=[\d.,])[Oo](?=\d)|(?<=\d[.,]\d?)[Oo]/g, "0")
    .replace(/(?<=\d)[lI|](?=[\d.,])|(?<=[\d.,])[lI|](?=\d)/g, "1")
    .replace(/(?<=[\d.,])B(?=\d)|(?<=\d)B(?=[\d.,])/g, "8")
    .replace(/(?<=\d\s?)(?:1b|Ib|lb|1bs|Ibs|lbs)\b/g, "lb")
    .replace(/\/\s?(?:1b|Ib)\b/g, "/lb")
    .replace(/(\d)\s*[.,]\s(?=\d{2,3}\b)/g, "$1.")
    .replace(/(?<=\d),(?=\d{2,3}\b)/g, ".");
}

const UNIT = (u: string | undefined) => (u ? (u.toLowerCase().replace(/\s|s$/g, "") as "kg" | "lb" | "g" | "100g") : null);

export function readNumbers(rawText: string): LabelNumber[] {
  const text = fixDigits(rawText);
  const out: LabelNumber[] = [];
  // Units and "$" only on the same line as the number: the next line's "$" belongs to the next number.
  const re = /(\$|S(?=\d))?[ \t]?(\d{1,6}(?:\.\d{1,3})?)(?!\d)[ \t]*(\$)?[ \t]*(\/|per\b)?[ \t]*(kg|lbs?|100[ \t]?g|g)?(?![a-z])/gi;
  for (const m of text.matchAll(re)) {
    const raw = m[2]!;
    if (/^\d{7,}$/.test(raw) || /^20[2-3]\d$/.test(raw)) continue; // barcodes, years
    if (/[/-]\d?$/.test(text.slice(Math.max(0, m.index - 2), m.index)) && !m[1]) continue; // dates
    const dollar = !!(m[1] || m[3]);
    const u = UNIT(m[5]);
    const headed = u ? null : text.slice(Math.max(0, m.index - 16), m.index).match(/\/\s?(kg|lb|100\s?g)\W{0,10}$/i);
    const per = u && (m[4] || u === "100g") ? (u as LabelNumber["per"]) : headed ? (UNIT(headed[1]) as LabelNumber["per"]) : null;
    const unit = u && !(m[4] || u === "100g") ? (u as LabelNumber["unit"]) : null;
    const atSign = /@\s*\$?\s*$/.test(text.slice(Math.max(0, m.index - 3), m.index + (m[1] ? 1 : 0)));
    const [whole, dec = ""] = raw.split(".") as [string, string?];
    const value = Number(raw);
    const variants: Variant[] = [];
    if (dec) variants.push({ value, decimals: dec.length, cost: 0 });
    else if (raw.length >= 3 && raw.length <= 6) {
      // the decimal point got lost: 2366 -> 23.66, 3246 -> 3.246
      variants.push({ value: value / 100, decimals: 2, cost: 2 });
      if (raw.length >= 4) variants.push({ value: value / 1000, decimals: 3, cost: 2 });
    } else variants.push({ value, decimals: 0, cost: 0 });
    // "$" read as 5 or 8: 523.66 -> 23.66
    if (!dollar && dec && /^[58]\d+$/.test(whole) && whole.length >= 2) variants.push({ value: Number(raw.slice(1)), decimals: dec.length, cost: 2, dollar: true });
    out.push({ raw: m[0].trim(), at: m.index, dollar, per, unit, atSign, variants });
  }
  // OCR reads a label several times: "$17.88/lb" in one pass tells what a bare "17.88" in another is.
  const perOf = new Map<number, LabelNumber["per"]>();
  const unitOf = new Map<number, LabelNumber["unit"]>();
  for (const n of out) {
    const v = n.variants[0]!.value;
    if (n.per && !perOf.has(v)) perOf.set(v, n.per);
    if (n.unit && !unitOf.has(v)) unitOf.set(v, n.unit);
  }
  for (const n of out) {
    const v = n.variants[0]!.value;
    if (!n.per && !n.unit && n.variants[0]!.cost === 0) {
      n.per = perOf.get(v) ?? null;
      n.unit = n.per ? null : (unitOf.get(v) ?? null);
    }
  }
  return out;
}

// ---------- the answer ----------

export interface LabelRead {
  totalCents: number;
  weight: number;
  weightUnit: "kg" | "lb";
  /** cents per kg / lb / 100 g, when known */
  unitCents: number | null;
  per: "kg" | "lb" | "100g" | null;
  /**
   * checked: price per kg, weight and total all read and they agree.
   * from-price: total and price per kg read, weight worked out (±1 g).
   * from-weight: total and weight read, price per kg worked out.
   */
  how: "checked" | "from-price" | "from-weight";
}

export type LabelOutcome =
  | { kind: "read"; read: LabelRead; discount: boolean }
  /** only the total is known (from the barcode): the weight has to be typed */
  | { kind: "total-only"; totalCents: number; discount: boolean }
  | { kind: "none"; why: string };

const cents = (n: number) => Math.round(n * 100);
const DISCOUNT = /\b(reduced|clearance|rabais|r[ée]duit|manager'?s special)\b|\bsave\s*\$?\d|\d\s?%\s*off/i;
const PER_GRAMS = { kg: 1000, lb: 453.59237, "100g": 100 } as const;
/** A weight worked out (not read) above this is a sign the wrong number was taken for the price. */
const MAX_WORKED_OUT_KG = 8;

/** Weights (in g for kg/100 g, in 0.01 lb for lb) that give exactly `total` at `unit` cents. */
function weightsFor(totalCents: number, unitCents: number, per: "kg" | "lb" | "100g"): number[] {
  const step = per === "lb" ? 100 : PER_GRAMS[per]; // weight steps per pricing unit
  const mid = (totalCents * step) / unitCents;
  const out: number[] = [];
  for (let w = Math.floor(mid) - 1; w <= Math.ceil(mid) + 1; w++) if (w > 0 && Math.round((unitCents * w) / step) === totalCents) out.push(w);
  return out;
}

/** "3.474" (or "3474") printed somewhere on the label. */
function printed(text: string, w: number, decimals: number): boolean {
  const whole = Math.floor(w / 10 ** decimals);
  const frac = String(w % 10 ** decimals).padStart(decimals, "0");
  return new RegExp(`(?<!\\d)${whole}[.,]?${frac}(?!\\d)`).test(text);
}

interface Candidate {
  read: LabelRead;
  score: number;
}

/**
 * The total is known (barcode). Find the price per kg or the weight on the
 * label; either one gives the other. Both found = checked.
 */
export function readWithTotal(totalCents: number, rawText: string): LabelOutcome {
  const text = fixDigits(rawText);
  const nums = readNumbers(rawText);
  const discount = DISCOUNT.test(text);
  const hasLb = /\blbs?\b/i.test(text);
  const otherDollars = new Set(nums.filter((n) => n.dollar).flatMap((n) => n.variants.filter((v) => v.decimals === 2 && cents(v.value) !== totalCents).map((v) => cents(v.value))));
  const cands: Candidate[] = [];

  // A) a price per kg / lb / 100 g
  for (const n of nums) {
    if (n.unit) continue;
    for (const v of n.variants) {
      if (v.decimals !== 2 || cents(v.value) === totalCents || v.value < 0.5 || v.value > 200) continue;
      const per = n.per ?? (hasLb && !/\bkg\b/i.test(text) ? "lb" : "kg");
      if (per === "100g" && v.value > 15) continue;
      const ws = weightsFor(totalCents, cents(v.value), per);
      const decimals = per === "lb" ? 2 : 3;
      const ok = ws.filter((w) => (per === "lb" ? w / 100 : w / 1000) >= 0.05 && (per === "lb" ? w / 100 : w / 1000) <= 40);
      if (!ok.length) continue;
      const seen = ok.find((w) => printed(text, w, decimals));
      let score = -v.cost;
      if (n.per) score += 3;
      if (n.atSign) score += 3;
      if (n.dollar || v.dollar) score += 1;
      if ((n.dollar || v.dollar) && otherDollars.size === 1) score += 2; // labels print two dollar amounts: this and the total
      if (seen) score += 4;
      const w = seen ?? ok[0]!;
      cands.push({
        score,
        read: { totalCents, weight: per === "lb" ? w / 100 : w / 1000, weightUnit: per === "lb" ? "lb" : "kg", unitCents: cents(v.value), per, how: seen ? "checked" : "from-price" },
      });
    }
  }

  // B) a weight: "1.972kg", "1.05 lb", or a bare 3-decimal number
  for (const n of nums) {
    if (n.dollar || n.per || n.atSign) continue;
    for (const v of n.variants) {
      const unit = n.unit === "lb" ? "lb" : n.unit === "g" ? null : "kg";
      if (!unit || (unit === "kg" && v.decimals !== 3) || (unit === "lb" && v.decimals !== 2)) continue;
      if (v.value < 0.05 || v.value > 40) continue;
      const perUnit = totalCents / v.value; // cents per kg / lb
      if (perUnit < 50 || perUnit > 20_000) continue;
      let score = -v.cost + 2; // 3 decimals: how scales print kg
      if (n.unit) score += 3;
      // the price per kg this weight implies is printed too: all three agree
      const priceSeen = nums.some((p) => p !== n && !p.unit && p.variants.some((pv) => pv.decimals === 2 && Math.abs(cents(pv.value) - perUnit) <= 1));
      if (priceSeen) score += 4;
      cands.push({ score, read: { totalCents, weight: v.value, weightUnit: unit, unitCents: Math.round(perUnit), per: unit, how: priceSeen ? "checked" : "from-weight" } });
    }
  }

  // A weight worked out from a price per kg that matches a weight printed on the label
  // (within a store's rounding, e.g. Longo's prices per 100 g) is that printed weight.
  for (const c of cands) {
    if (c.read.how !== "from-price") continue;
    const printedWeight = cands.find((w) => w.read.how === "from-weight" && w.read.weightUnit === c.read.weightUnit && Math.abs(w.read.weight - c.read.weight) <= c.read.weight * 0.01);
    if (printedWeight) {
      c.read = { ...c.read, weight: printedWeight.read.weight, how: "checked" };
      c.score += 4;
    } else if (c.read.weight > MAX_WORKED_OUT_KG * (c.read.weightUnit === "lb" ? 2.2 : 1)) {
      c.score = -99; // nobody's pack weighs that: the wrong number was taken for the price
    }
  }

  cands.sort((a, b) => b.score - a.score);
  const [best, next] = cands;
  if (!best || best.score < 3) return { kind: "total-only", totalCents, discount };
  const sameWeight = (a: LabelRead, b: LabelRead) => a.weightUnit === b.weightUnit && Math.abs(a.weight - b.weight) <= 0.0021;
  if (next && next.score >= best.score - 1 && !sameWeight(best.read, next.read)) return { kind: "total-only", totalCents, discount };
  return { kind: "read", read: best.read, discount };
}

/** No barcode: all three numbers have to be on the label and agree. */
export function readWithoutTotal(rawText: string): LabelOutcome {
  const text = fixDigits(rawText);
  const nums = readNumbers(rawText);
  if (DISCOUNT.test(text)) return { kind: "none", why: "discount sticker" };
  const hasLb = /\blbs?\b/i.test(text);
  const has100g = /100\s?g\b/i.test(text);
  const maxMoney = Math.max(0, ...nums.flatMap((n) => n.variants.filter((v) => v.decimals === 2).map((v) => v.value)));
  const found: (Candidate & { unitKnown: boolean })[] = [];
  for (const a of nums) for (const av of a.variants) {
    if (av.decimals !== 2 || a.unit) continue;
    for (const b of nums) {
      if (b === a) continue;
      for (const bv of b.variants) {
        if (bv.decimals < 2) continue;
        for (const [factor, per100] of [[1, false], [10, true]] as const) {
          if (per100 && a.per !== "100g" && !(has100g && !a.per && av.value <= 15 && bv.decimals === 3)) continue;
          if (av.value < 0.2 || av.value > 200 || bv.value < 0.05 || bv.value > 40) continue;
          const product = av.value * bv.value * factor;
          if (product < 0.5 || product > 800) continue;
          for (const c of nums) {
            if (c === a || c === b) continue;
            for (const cv of c.variants) {
              if (cv.decimals !== 2 || Math.abs(cents(cv.value) - product * 100) > 1.01 || cents(cv.value) === cents(av.value)) continue;
              let score = -(av.cost + bv.cost + cv.cost);
              if (c.dollar || cv.dollar) score += 2;
              if (cv.value >= maxMoney - 0.001) score += 2;
              if (bv.decimals === 3) score += 2;
              if (a.per || a.atSign) score += 3;
              if (b.unit) score += 2;
              if (b.per || b.dollar || b.atSign) score -= 3;
              if (c.per || c.unit) score -= 3;
              if (a.dollar) score += 1;
              const per: "kg" | "lb" | "100g" = per100 || a.per === "100g" ? "100g" : a.per === "lb" || b.unit === "lb" ? "lb" : a.per === "kg" || b.unit === "kg" || bv.decimals === 3 ? "kg" : hasLb ? "lb" : "kg";
              if (per === "kg") score += 1;
              const unitKnown = per100 || !!a.per || !!b.unit || bv.decimals === 3;
              found.push({
                unitKnown,
                score,
                read: { totalCents: cents(cv.value), weight: bv.value, weightUnit: per === "lb" ? "lb" : "kg", unitCents: cents(av.value), per, how: "checked" },
              });
            }
          }
        }
      }
    }
  }
  found.sort((x, y) => y.score - x.score);
  const [best] = found;
  if (!best) return { kind: "none", why: "no numbers that add up" };
  if (best.score < 2) return { kind: "none", why: "weak match" };
  if (!best.unitKnown) return { kind: "none", why: "kg or lb unclear" };
  const rival = found.find((t) => t.read.totalCents !== best.read.totalCents);
  if (rival && rival.score >= best.score - 1) return { kind: "none", why: "ambiguous" };
  return { kind: "read", read: best.read, discount: false };
}

/** Barcode first (exact total), then the text. `texts`: OCR of the label the right way up, best guess first. */
export function readLabel(barcode: PriceBarcode | null, texts: string[]): LabelOutcome {
  let total = barcode?.cents ?? null;
  if (total === null && barcode?.maybeCents.length) {
    // An unconfirmed barcode layout: only use a total the label itself prints.
    total = barcode.maybeCents.find((c) => texts.some((t) => readNumbers(t).some((n) => n.variants.some((v) => v.decimals === 2 && cents(v.value) === c)))) ?? null;
  }
  if (total !== null) {
    let partial: LabelOutcome = { kind: "total-only", totalCents: total, discount: false };
    for (const t of texts) {
      const r = readWithTotal(total, t);
      if (r.kind === "read") return r;
      if (r.kind === "total-only" && r.discount) partial = r;
    }
    return partial;
  }
  for (const t of texts) {
    const r = readWithoutTotal(t);
    if (r.kind === "read") return r;
  }
  return { kind: "none", why: "no barcode, and the numbers on the label couldn't be read" };
}
