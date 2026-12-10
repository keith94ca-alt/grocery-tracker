import { describe, expect, it } from "vitest";
import { addMonths, formatDate, isIsoDate, localDate, v1TimestampToDate } from "./dates";

describe("localDate", () => {
  it("uses Toronto time, not UTC (10 PM Dec 10 EST is Dec 11 UTC)", () => {
    expect(localDate(new Date("2026-12-11T03:00:00Z"))).toBe("2026-12-10");
  });
  it("handles daylight time", () => {
    expect(localDate(new Date("2026-07-01T03:30:00Z"))).toBe("2026-06-30");
  });
});

describe("addMonths", () => {
  it("clamps to the end of shorter months", () => {
    expect(addMonths("2026-08-31", -6)).toBe("2026-02-28");
    expect(addMonths("2026-12-10", -6)).toBe("2026-06-10");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
  });
});

describe("v1TimestampToDate", () => {
  it("keeps the picked date for v1 form entries stored as UTC midnight", () => {
    expect(v1TimestampToDate(new Date("2026-03-19T00:00:00.000Z"))).toBe("2026-03-19");
  });
  it("converts real timestamps to the local date", () => {
    // 10:30 PM EDT on Mar 19
    expect(v1TimestampToDate(new Date("2026-03-20T02:30:00.000Z"))).toBe("2026-03-19");
  });
});

describe("isIsoDate / formatDate", () => {
  it("validates real calendar dates only", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-2-3")).toBe(false);
  });
  it("adds the year only when it differs", () => {
    expect(formatDate("2026-03-12", "2026-12-10")).toBe("Mar 12");
    expect(formatDate("2025-03-12", "2026-12-10")).toBe("Mar 12, 2025");
  });
});
