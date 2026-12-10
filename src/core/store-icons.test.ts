import { describe, expect, it } from "vitest";
import { findLogo, logoKey, monogram, monogramTone } from "./store-icons";

const logos = {
  [logoKey("Costco")]: "costco.jpg",
  [logoKey("T&T Supermarket")]: "tt.jpg",
  [logoKey("No Frills")]: "nofrills.jpg",
  [logoKey("Metro")]: "metro.jpg",
  [logoKey("Walmart")]: "walmart.jpg",
};

describe("findLogo", () => {
  it("matches names regardless of case, spaces and punctuation", () => {
    expect(findLogo(logos, "costco")).toBe("costco.jpg");
    expect(findLogo(logos, "NoFrills")).toBe("nofrills.jpg");
    expect(findLogo(logos, " no frills ")).toBe("nofrills.jpg");
  });
  it("matches a longer or shorter version of the same name", () => {
    expect(findLogo(logos, "Walmart Supercentre")).toBe("walmart.jpg");
    expect(findLogo(logos, "Costco Burlington")).toBe("costco.jpg");
  });
  it("needs 4+ letters for a partial match", () => {
    expect(findLogo(logos, "T&T")).toBeNull(); // "tt" is too short to trust
    expect(findLogo(logos, "Stemmlers")).toBeNull();
    expect(findLogo(logos, "")).toBeNull();
  });
});

describe("monogram", () => {
  it.each([
    ["Stemmlers", "S"],
    ["Gerber meats", "GM"],
    ["St. Jacobs Market", "SJ"],
    ["T&T Supermarket", "TT"],
    ["  ", "?"],
  ])("%s -> %s", (name, m) => expect(monogram(name)).toBe(m));
  it("gives the same store the same tone every time", () => {
    expect(monogramTone("Stemmlers")).toBe(monogramTone("stemmlers"));
  });
});
