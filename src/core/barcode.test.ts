import { describe, expect, it } from "vitest";
import { checkDigitOk, expandUpcE, formatCode, productCode } from "./barcode";

describe("productCode", () => {
  it("UPC-A and EAN-13 with a leading 0 are the same product", () => {
    expect(productCode("062891512345", "UPC-A")).toBe("0062891512345");
    expect(productCode("0062891512345", "EAN-13")).toBe("0062891512345");
    expect(productCode("062891512345")).toBe("0062891512345");
    expect(productCode("0 62891 51234 5")).toBe("0062891512345");
  });
  it("EAN-13 from elsewhere stays as is", () => {
    expect(productCode("7622210449283", "EAN-13")).toBe("7622210449283");
    expect(productCode("4006381333931")).toBe("4006381333931");
  });
  it("UPC-E expands to the same code as its UPC-A", () => {
    expect(expandUpcE("04252614")).toBe("042100005264");
    expect(productCode("04252614", "UPC-E")).toBe("0042100005264");
    expect(productCode("042100005264", "UPC-A")).toBe(productCode("04252614", "UPC-E"));
    // each of the UPC-E layouts
    expect(expandUpcE("01234505")).toBe("012000003455"); // last digit 0-2: maker code is 3 digits
    expect(expandUpcE("01234531")).toBe("012300000451"); // 3: maker code 3 digits, product 2
    expect(expandUpcE("01234543")).toBe("012340000053"); // 4
    expect(expandUpcE("01234565")).toBe("012345000065"); // 5-9
    expect(expandUpcE("01234532")).toBe(null); // bad check digit
  });
  it("EAN-8 stays 8 digits", () => {
    expect(productCode("96385074", "EAN-8")).toBe("96385074");
    expect(checkDigitOk("96385074")).toBe(true);
  });
  it("an 8-digit code with no format: UPC-E only when EAN-8 doesn't fit", () => {
    expect(productCode("96385074")).toBe("96385074");
    expect(productCode("04252614")).toBe("0042100005264");
  });
  it("a wrong check digit is refused", () => {
    expect(productCode("062891512346")).toBeNull();
    expect(productCode("7622210449284")).toBeNull();
  });
  it("store-only codes aren't products: weighed meat, in-store numbers, coupons", () => {
    expect(productCode("255501526720")).toBeNull(); // Costco thighs label (UPC prefix 2)
    expect(productCode("0221927834121")).toBeNull(); // Costco ground beef (EAN-13 "02…")
    expect(productCode("2012345678909")).toBeNull(); // EAN-13 "20…"
    expect(productCode("512345678900")).toBeNull(); // UPC coupon "5…"
  });
  it("junk", () => {
    expect(productCode("abc")).toBeNull();
    expect(productCode("12345")).toBeNull();
    expect(productCode("")).toBeNull();
  });
  it("formats for reading", () => {
    expect(formatCode("0062891512345")).toBe("0 62891 51234 5");
    expect(formatCode("7622210449283")).toBe("7 622210 449283");
    expect(formatCode("96385074")).toBe("9638 5074");
  });
});
