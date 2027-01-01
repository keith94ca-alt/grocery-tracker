import { describe, expect, it } from "vitest";
import { addMonths, formatDate, isIsoDate, localDate, meantPastDate, specialEnds, v1TimestampToDate } from "./dates";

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

describe("specialEnds", () => {
  const today = "2026-12-31";
  it("days left within the week, the date after that", () => {
    expect(specialEnds("2026-12-31T23:59:59-05:00", today)).toBe("last day");
    expect(specialEnds("2027-01-01T23:59:59-05:00", today)).toBe("1 day left");
    expect(specialEnds("2027-01-06T23:59:59-05:00", today)).toBe("6 days left");
    expect(specialEnds("2027-01-07", today)).toBe("until Jan 7");
    expect(specialEnds("2027-01-20", "2027-01-02")).toBe("until Jan 20");
  });
  it("ended or unknown", () => {
    expect(specialEnds("2026-12-30", today)).toBe("ended");
    expect(specialEnds(null, today)).toBeNull();
    expect(specialEnds("soon", today)).toBeNull();
  });
});

describe("meantPastDate", () => {
  it("only the day changed on Jan 1 (Keith's 29/01/2027): Dec 29 last year", () => {
    expect(meantPastDate("2027-01-29", "2027-01-01")).toBe("2026-12-29");
  });
  it("month changed too: the same date last year", () => {
    expect(meantPastDate("2027-12-29", "2027-01-01")).toBe("2026-12-29");
    expect(meantPastDate("2027-06-15", "2027-01-01")).toBe("2026-06-15");
  });
  it("later in the year: the day typed ahead of today means last month", () => {
    expect(meantPastDate("2027-03-20", "2027-03-05")).toBe("2027-02-20");
  });
  it("today or earlier: nothing to fix", () => {
    expect(meantPastDate("2027-01-01", "2027-01-01")).toBeNull();
    expect(meantPastDate("2026-12-29", "2027-01-01")).toBeNull();
  });
  it("still in the future after stepping back: no guess", () => {
    expect(meantPastDate("2028-06-01", "2027-01-01")).toBeNull();
  });
  it("a day that doesn't exist a month back is clamped (Mar 31 -> Feb 28)", () => {
    expect(meantPastDate("2027-03-31", "2027-03-10")).toBe("2027-02-28");
  });
  it("junk", () => {
    expect(meantPastDate("2027-13-01", "2027-01-01")).toBeNull();
    expect(meantPastDate("", "2027-01-01")).toBeNull();
  });
});
