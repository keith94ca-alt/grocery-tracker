import { describe, expect, it } from "vitest";
import { type Purchase, basketChange, buyingRhythm, cheapestStore, lastMonths, priceTrend, saleRhythm, spendBy, spendByMonth, spendOf, specialSavings } from "./stats";

const buy = (o: Partial<Purchase>): Purchase => ({
  productId: 1,
  name: "Chicken",
  category: "Meat",
  storeName: "Costco",
  paidOn: "2026-12-01",
  isSale: false,
  local: true,
  spendCents: 1000,
  unitCents: 1000,
  ...o,
});

describe("spendOf", () => {
  it("a weighed pack or a pack is what was paid; a shelf rate isn't spending", () => {
    expect(spendOf({ priceCents: 2672, quantity: 3.474, unit: "kg" }, null)).toBe(2672);
    expect(spendOf({ priceCents: 700, quantity: 2, unit: "each" }, null)).toBe(700);
    expect(spendOf({ priceCents: 769, quantity: 1, unit: "kg" }, null)).toBeNull();
    expect(spendOf({ priceCents: 769, quantity: 1, unit: "kg" }, 2672)).toBe(2672);
  });
});

describe("spending", () => {
  it("by month, including months with nothing", () => {
    expect(lastMonths("2026-12-31", 3)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(lastMonths("2027-01-15", 2)).toEqual(["2026-12", "2027-01"]);
    const p = [buy({ paidOn: "2026-12-05" }), buy({ paidOn: "2026-12-20", spendCents: 500 }), buy({ paidOn: "2026-10-01", spendCents: null })];
    expect(spendByMonth(p, lastMonths("2026-12-31", 3))).toEqual([
      { month: "2026-10", cents: 0 },
      { month: "2026-11", cents: 0 },
      { month: "2026-12", cents: 1500 },
    ]);
  });
  it("by store, biggest first", () => {
    const p = [buy({}), buy({ storeName: "Metro", spendCents: 3000 }), buy({ storeName: "Costco", spendCents: 500 })];
    expect(spendBy(p, (x) => x.storeName)).toEqual([
      { key: "Metro", cents: 3000, count: 1 },
      { key: "Costco", cents: 1500, count: 2 },
    ]);
  });
  it("saved on specials: what the same amount would have cost at the usual price", () => {
    // paid $20 at $8/kg (2.5 kg) when the usual is $10/kg: saved $5
    const p = [buy({ isSale: true, spendCents: 2000, unitCents: 800 }), buy({ isSale: true, spendCents: 2000, unitCents: 1200 }), buy({ spendCents: 2000, unitCents: 800 })];
    expect(specialSavings(p, () => 1000)).toEqual({ cents: 500, count: 1 });
  });
});

describe("prices over time", () => {
  it("trend needs two months between first and last", () => {
    expect(priceTrend([{ date: "2026-12-01", unitCents: 1000 }, { date: "2026-12-20", unitCents: 1200 }])).toBeNull();
    const t = priceTrend([
      { date: "2026-03-01", unitCents: 1000 },
      { date: "2026-03-10", unitCents: 1000 },
      { date: "2026-12-01", unitCents: 1100 },
      { date: "2026-12-20", unitCents: 1140 },
    ]);
    expect(t?.since).toBe("2026-03-01");
    expect(t?.pct).toBeCloseTo(0.12);
  });
  it("trend compares a store with itself, not Costco with Metro", () => {
    const points = [
      { date: "2026-01-05", unitCents: 700, storeName: "Costco" },
      { date: "2026-02-05", unitCents: 950, storeName: "Metro" },
      { date: "2026-06-05", unitCents: 720, storeName: "Costco" },
      { date: "2026-12-05", unitCents: 735, storeName: "Costco" },
      { date: "2026-12-10", unitCents: 990, storeName: "Metro" },
    ];
    const tr = priceTrend(points);
    expect(tr?.storeName).toBe("Costco");
    expect(tr?.pct).toBeCloseTo(0.05);
  });
  it("basket: now vs N months ago, weighted by spend", () => {
    const items = [
      { productId: 1, weight: 3000, regular: [{ date: "2025-12-20", unitCents: 1000 }, { date: "2026-12-10", unitCents: 1100 }] },
      { productId: 2, weight: 1000, regular: [{ date: "2026-01-05", unitCents: 500 }, { date: "2026-12-01", unitCents: 500 }] },
      { productId: 3, weight: 9999, regular: [{ date: "2026-12-01", unitCents: 500 }] },
    ];
    const b = basketChange(items, "2026-12-31", 12);
    expect(b?.items).toBe(2);
    expect(b?.pct).toBeCloseTo(0.075); // (1.1 * 3000 + 1 * 1000) / 4000 - 1
    expect(basketChange(items.slice(0, 1), "2026-12-31", 12)).toBeNull();
  });
});

describe("habits", () => {
  it("buying rhythm from three or more shopping days", () => {
    expect(buyingRhythm(["2026-12-01", "2026-12-15"], "2026-12-31")).toBeNull();
    expect(buyingRhythm(["2026-11-17", "2026-12-01", "2026-12-15", "2026-12-15"], "2026-12-31")).toEqual({ everyDays: 14, last: "2026-12-15", due: "2026-12-29", overdue: true });
  });
  it("cheapest store needs two stores and a real difference", () => {
    const p = [
      { date: "2026-12-01", unitCents: 800, storeName: "Costco" },
      { date: "2026-12-02", unitCents: 1000, storeName: "Metro" },
    ];
    expect(cheapestStore(p)).toMatchObject({ storeName: "Costco", vs: "Metro" });
    expect(cheapestStore(p)?.pct).toBeCloseTo(0.2);
    expect(cheapestStore(p.slice(0, 1))).toBeNull();
  });
  it("sale rhythm: how often on special, and how often at its low", () => {
    const weeks = ["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22", "2026-10-29", "2026-11-05", "2026-11-12", "2026-11-19"];
    const found = [
      { date: "2026-10-01", unitCents: 700, storeName: "No Frills" },
      { date: "2026-10-22", unitCents: 900, storeName: "Metro" },
      { date: "2026-10-29", unitCents: 710, storeName: "No Frills" },
      { date: "2026-11-19", unitCents: 705, storeName: "No Frills" },
    ];
    const r = saleRhythm(found, weeks);
    expect(r).toMatchObject({ onSpecial: 4, weeks: 8, usualStore: "No Frills", lowEveryWeeks: 4 });
    expect(r?.low?.date).toBe("2026-11-19");
    expect(saleRhythm(found, weeks.slice(0, 3))).toBeNull();
  });
});
