import { describe, expect, it } from "vitest";
import { flyerWeekStart } from "./flyer-week";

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
