import { describe, expect, it } from "vitest";
import fixtures from "./label-fixtures.json";
import { parsePriceBarcode, readLabel, readWithTotal, readWithoutTotal } from "./label-read";

describe("parsePriceBarcode", () => {
  it("reads Costco's in-store codes: item number and total", () => {
    expect(parsePriceBarcode("0255501526720")).toEqual({ item: "55501", cents: 2672, maybeCents: [] });
    expect(parsePriceBarcode("221927834121")).toEqual({ item: "21927", cents: 3412, maybeCents: [] });
  });
  it("ignores ordinary product barcodes and misreads", () => {
    expect(parsePriceBarcode("0628915123457")).toBeNull(); // a normal UPC
    expect(parsePriceBarcode("0255501526721")).toBeNull(); // bad check digit
    expect(parsePriceBarcode("hello")).toBeNull();
  });
  it("another store's layout is only a hint", () => {
    const b = parsePriceBarcode("212345012345");
    expect(b?.cents ?? null).toBeNull();
  });
});

// Real photos of Costco labels (Dec 2026): barcode text and Tesseract's OCR text, upright and turned over.
describe("Keith's Costco photos", () => {
  for (const f of fixtures) {
    it(f.what, () => {
      const code = f.codes.map((c) => parsePriceBarcode(c.text)).find(Boolean) ?? null;
      const flip = f.codes[0]?.orientation === 180;
      const r = readLabel(code, flip ? [f.texts["180"], f.texts["0"]] : [f.texts["0"], f.texts["180"]]);
      if (r.kind === "read") {
        // whatever was found must be right
        expect(r.read.totalCents).toBe(Math.round(f.total * 100));
        expect(r.read.weight).toBeCloseTo(f.weight, 2);
      } else if (r.kind === "total-only") {
        expect(r.totalCents).toBe(Math.round(f.total * 100));
      }
      expect(r.kind).toBe(
        ({ "1000263147.jpg": "none", "1000263224.jpg": "read", "1000263225.jpg": "read", "1000263226.jpg": "total-only", "1000263228.jpg": "read" } as Record<string, string>)[f.file],
      );
    });
  }
});

describe("price per kg or weight, whichever can be read", () => {
  it("both: checked", () => expect(readWithTotal(3094, "$/kg $15.69 NET WT 1.972kg TOTAL $30.94")).toMatchObject({ kind: "read", read: { how: "checked", weight: 1.972, unitCents: 1569 } }));
  it("only the price per kg: weight worked out", () => expect(readWithTotal(2672, "$/kg $7.69 NET WT/CT ATAkg TOTAL")).toMatchObject({ kind: "read", read: { how: "from-price", weight: 3.474 } }));
  it("only the weight: price per kg worked out", () => expect(readWithTotal(2328, "NET WT 3.108 kg  $/kg 7.4? TOTAL")).toMatchObject({ kind: "read", read: { how: "from-weight", weight: 3.108, unitCents: 749 } }));
  it("per lb at the butcher", () => expect(readWithTotal(1923, "1.05 lb @ $18.31/lb TOTAL")).toMatchObject({ kind: "read", read: { weightUnit: "lb", weight: 1.05 } }));
  it("neither: the total alone", () => expect(readWithTotal(2328, "CHICKEN DRUMSTICKS BEST BEFORE")).toEqual({ kind: "total-only", totalCents: 2328, discount: false }));
  it("two different readings: neither", () => expect(readWithTotal(2000, "4.000 5.000").kind).toBe("total-only"));
});

describe("no barcode", () => {
  it("all three numbers have to agree", () => {
    expect(readWithoutTotal("$/kg 7.39 NET kg 3.200 TOTAL PRICE $23.65")).toMatchObject({ kind: "read", read: { totalCents: 2365, weight: 3.2 } });
    expect(readWithoutTotal("$/kg 7.39 NET kg 3.200 TOTAL PRICE $24.65").kind).toBe("none");
  });
  it("refuses a reduced sticker", () => expect(readWithoutTotal("REDUCED $/kg 7.39 NET kg 3.200 TOTAL $23.65")).toEqual({ kind: "none", why: "discount sticker" }));
});
