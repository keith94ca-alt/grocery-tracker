import { describe, expect, it } from "vitest";
import { flyerWeekStart, isRunning } from "./flyer-week";

describe("isRunning", () => {
  const now = new Date("2026-12-11T15:00:00Z");
  it("checks both ends", () => {
    expect(isRunning("2026-12-10T05:00:00+00:00", "2026-12-17T04:59:59+00:00", now)).toBe(true);
    expect(isRunning("2026-12-03T05:00:00+00:00", "2026-12-10T04:59:59+00:00", now)).toBe(false);
    expect(isRunning("2026-12-12T05:00:00+00:00", null, now)).toBe(false);
  });
  it("treats missing or garbled dates as running", () => {
    expect(isRunning(null, undefined, now)).toBe(true);
    expect(isRunning("soon", "later", now)).toBe(true);
  });
});

describe("flyerWeekStart (Toronto time)", () => {
  it("Thursday before 6 AM still belongs to last week", () => {
    expect(flyerWeekStart(new Date("2026-12-10T10:00:00Z"))).toBe("2026-12-03"); // 5 AM EST
  });
  it("Thursday from 6 AM is the new week", () => {
    expect(flyerWeekStart(new Date("2026-12-10T12:00:00Z"))).toBe("2026-12-10"); // 7 AM EST
  });
  it("Wednesday night is the end of the week", () => {
    expect(flyerWeekStart(new Date("2026-12-17T04:30:00Z"))).toBe("2026-12-10"); // Wed 11:30 PM EST
  });
  it("works across months and daylight time", () => {
    expect(flyerWeekStart(new Date("2026-07-05T16:00:00Z"))).toBe("2026-07-02"); // Sunday
  });
});
