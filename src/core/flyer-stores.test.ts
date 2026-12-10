import { describe, expect, it } from "vitest";
import { includedFlyerStores, isDefaultFlyerStore } from "./flyer-stores";

describe("flyer stores", () => {
  it("includes grocery chains by default", () => {
    for (const s of ["No Frills", "FreshCo", "Real Canadian Superstore", "T&T Supermarket", "Longos", "Food Basics", "Zehrs", "Costco"]) {
      expect(isDefaultFlyerStore(s)).toBe(true);
    }
    for (const s of ["Shoppers Drug Mart", "Princess Auto", "EB Games Canada", "Rexall", "Dollarama", "Pet Valu"]) {
      expect(isDefaultFlyerStore(s)).toBe(false);
    }
  });
  it("uses the saved selection when there is one", () => {
    expect([...includedFlyerStores(["Metro", "Rexall"], null)]).toEqual(["Metro"]);
    expect([...includedFlyerStores(["Metro", "Rexall"], ["Rexall"])]).toEqual(["Rexall"]);
  });
});
