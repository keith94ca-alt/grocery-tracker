/**
 * Product barcodes (UPC / EAN): one way to write each, so a product matches
 * however the scanner reports it.
 *
 * - UPC-A "062891512345" and EAN-13 "0062891512345" are the same code: kept as 13 digits.
 * - UPC-E (the short 8-digit code on small packs) is expanded to its UPC-A, then 13 digits.
 * - EAN-8 stays 8 digits (its own numbering; never the same as a 13-digit code).
 *
 * In-store codes (weighed meat and deli labels, coupons) aren't products:
 * the number belongs to the store. Those return null here.
 */

export type BarcodeFormat = "UPC-A" | "UPC-E" | "EAN-13" | "EAN-8";

/** GTIN check digit: the last digit makes the weighted sum a multiple of 10. */
export function checkDigitOk(digits: string): boolean {
  if (!/^\d{8,14}$/.test(digits)) return false;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

/** UPC-E "04252614" -> UPC-A "042100005264". Null when it isn't a valid UPC-E. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0]!;
  const [d1, d2, d3, d4, d5, d6] = code.slice(1, 7).split("") as [string, string, string, string, string, string];
  const check = code[7]!;
  let body: string;
  if (d6 === "0" || d6 === "1" || d6 === "2") body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  else if (d6 === "3") body = `${d1}${d2}${d3}00000${d4}${d5}`;
  else if (d6 === "4") body = `${d1}${d2}${d3}${d4}00000${d5}`;
  else body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  const upcA = `${ns}${body}${check}`;
  return checkDigitOk(upcA) ? upcA : null;
}

/** Store-only numbers: GS1 prefixes 02, 04 and 20–29 (weighed items, in-store codes), 05 and 99 (coupons). */
function inStore(gtin13: string): boolean {
  return /^(0[245]|2\d|99)/.test(gtin13);
}

/**
 * The code a product is remembered by, or null when this isn't a product barcode.
 * `format` is what the scanner said; without it an 8-digit code is read as EAN-8
 * unless only the UPC-E reading is valid.
 */
export function productCode(text: string, format?: string | null): string | null {
  const d = text.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(d)) return null;
  let gtin: string | null = null;
  if (d.length === 8) {
    const upcE = format === "UPC-E" || (format !== "EAN-8" && !checkDigitOk(d)) ? expandUpcE(d) : null;
    if (upcE) gtin = `0${upcE}`;
    else if (format !== "UPC-E" && checkDigitOk(d)) return /^[02]/.test(d) ? null : d; // EAN-8 ("0…" and "2…" are store-only)
    else return null;
  } else if (d.length === 12 && checkDigitOk(d)) gtin = `0${d}`;
  else if (d.length === 13 && checkDigitOk(d)) gtin = d;
  else if (d.length === 14 && d.startsWith("0") && checkDigitOk(d)) gtin = d.slice(1);
  if (!gtin || inStore(gtin)) return null;
  return gtin;
}

/** For showing: "0 62891 51234 5" (UPC-A), "7 622210 449283" (EAN-13), "9638 5074" (EAN-8). */
export function formatCode(code: string): string {
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;
  if (code.startsWith("0")) {
    const a = code.slice(1);
    return `${a[0]} ${a.slice(1, 6)} ${a.slice(6, 11)} ${a[11]}`;
  }
  return `${code[0]} ${code.slice(1, 7)} ${code.slice(7)}`;
}
