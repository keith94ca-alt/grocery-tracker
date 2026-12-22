import { describe, expect, it } from "vitest";
import { cleanName, findByName, looseKey, nameKey, storeKey } from "./names";

describe("names", () => {
  it("ignores case, accents and spacing", () => {
    expect(nameKey("  CRÈME   FRAÎCHE ")).toBe(nameKey("Crème fraîche"));
    expect(nameKey("JALAPEÑO")).toBe(nameKey("Jalapeno"));
    expect(nameKey("🥑🥑")).toBe("🥑🥑");
  });
  it("strips invisible characters", () => {
    expect(cleanName("null\u0000byte")).toBe("null byte");
    expect(cleanName("\u200b")).toBe("");
  });
  it("store punctuation doesn't matter", () => {
    expect(storeKey("Sobey's")).toBe(storeKey("sobeys"));
    expect(storeKey("  St. Jacobs   Market ")).toBe("st jacobs market");
  });
  it.each([["Egg", "Eggs"], ["Strawberry", "strawberries"], ["Tomato", "Tomatoes"], ["Chicken Thigh", "chicken thighs"]])("%s ~ %s", (a, b) =>
    expect(looseKey(a)).toBe(looseKey(b)),
  );
  it("does not mangle words that end in s", () => {
    expect(looseKey("Swiss hummus")).toBe("swiss hummus");
    expect(looseKey("Milk")).not.toBe(looseKey("Silk"));
  });
  it("prefers the exact name over a plural one", () => {
    const rows = [{ name: "Eggs" }, { name: "Egg" }];
    expect(findByName(rows, "egg", { loose: true })?.name).toBe("Egg");
    expect(findByName([{ name: "Eggs" }], "egg")).toBeUndefined();
    expect(findByName([{ name: "Eggs" }], "egg", { loose: true })?.name).toBe("Eggs");
  });
});
