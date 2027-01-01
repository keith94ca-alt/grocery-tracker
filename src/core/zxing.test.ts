import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ZXING_VERSION } from "./zxing";

describe("zxing", () => {
  it("the served wasm matches the installed package", () => {
    const pkg = JSON.parse(readFileSync("node_modules/zxing-wasm/package.json", "utf8"));
    expect(ZXING_VERSION).toBe(pkg.version);
  });
});
