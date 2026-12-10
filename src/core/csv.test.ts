import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes commas, quotes and newlines; leaves numbers alone", () => {
    const csv = toCsv(["a", "b"], [["Butter, salted", 'say "hi"'], ["line\nbreak", -1.5], [null, true]]);
    expect(csv).toBe('\uFEFFa,b\r\n"Butter, salted","say ""hi"""\r\n"line\nbreak",-1.5\r\n,true\r\n');
  });
  it("defuses spreadsheet formulas in text", () => {
    expect(toCsv(["x"], [["=HYPERLINK(1)"]])).toContain("'=HYPERLINK(1)");
  });
});
