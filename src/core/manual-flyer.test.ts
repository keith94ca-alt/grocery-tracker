import { describe, expect, it } from "vitest";
import { toFlyerItem } from "./flyer";
import { boxPixels, flyerTimes, manualRawItems, parseManualFlyer, torontoOffset } from "./manual-flyer";

const base = { store: "Ethnic Supermarket", validFrom: "2027-01-01", validTo: "2027-01-07", flyerUrl: "https://img1.wsimg.com/x/Ethnic_Burlington_0101-0107.jpg" };
const parse = (items: unknown[], extra: object = {}) => parseManualFlyer({ ...base, ...extra, items });
const read = (items: unknown[]) => {
  const r = parse(items);
  if (!r.ok) throw new Error(r.error);
  return manualRawItems(r.flyer).map((x) => toFlyerItem(x)!);
};

describe("parseManualFlyer", () => {
  it("accepts a flyer", () => {
    const r = parse([{ name: "Oxtail", price: 8.88, unit: "lb", was: 10.99 }]);
    expect(r.ok && r.flyer.items[0]).toEqual({ name: "Oxtail", price: 8.88, count: 1, unit: "lb", was: 10.99, box: null });
    const b = parse([{ name: "Oxtail", price: 8.88, unit: "lb", box: [100, 200, 300, 400] }]);
    expect(b.ok && b.flyer.items[0]!.box).toEqual([100, 200, 300, 400]);
  });
  it("rejects anything that doesn't make sense, instead of guessing", () => {
    expect(parse([{ name: "Oxtail", price: "8.88", unit: "lb" }]).ok).toBe(false);
    expect(parse([{ name: "Oxtail", price: 8.88, unit: "pound" }]).ok).toBe(false);
    expect(parse([{ name: "", price: 8.88, unit: "lb" }]).ok).toBe(false);
    expect(parse([{ name: "Oxtail", price: 0, unit: "lb" }]).ok).toBe(false);
    expect(parse([{ name: "Oxtail", price: 2.88, count: 1.5, unit: "ea" }]).ok).toBe(false);
    expect(parse([]).ok).toBe(false);
    expect(parse([{ name: "Oxtail", price: 8.88, unit: "lb", box: [300, 200, 100, 400] }]).ok).toBe(false);
    expect(parse([{ name: "Oxtail", price: 8.88, unit: "lb", box: [0, 0, 1200, 400] }]).ok).toBe(false);
    expect(parse([{ name: "Oxtail", price: 8.88, unit: "lb" }], { validTo: "2026-12-31" }).ok).toBe(false);
    expect(parse([{ name: "Oxtail", price: 8.88, unit: "lb" }], { validTo: "2027-02-01" }).ok).toBe(false);
    expect(parse([{ name: "Oxtail", price: 8.88, unit: "lb" }], { flyerUrl: "http://x/y.jpg" }).ok).toBe(false);
  });
});

describe("boxPixels", () => {
  it("adds a margin and stays inside the image", () => {
    expect(boxPixels([100, 100, 200, 300], 2000, 1000)).toEqual({ left: 192, top: 92, width: 216, height: 216 });
    expect(boxPixels([0, 0, 1000, 1000], 500, 500)).toEqual({ left: 0, top: 0, width: 500, height: 500 });
  });
});

describe("manual flyer items read like Flipp's", () => {
  it("per-lb prices", () => {
    const [ox] = read([{ name: "Oxtail", price: 8.88, unit: "lb", was: 10.99 }]);
    expect(ox!.priceText).toBe("$8.88/lb");
    expect(ox!.normalized.kind).toBe("mass");
    expect(ox!.normalized.centsPerCanonical).toBeCloseTo(888 / 0.45359237, 3);
    expect(ox!.regularCents).toBe(1099);
  });
  it("cents and multi-buys", () => {
    const [drum, mush] = read([
      { name: "Chicken Drumstick", price: 0.88, unit: "lb" },
      { name: "Mini King Oyster Mushroom", price: 2.88, count: 2, unit: "ea" },
    ]);
    expect(drum!.priceText).toBe("$0.88/lb");
    expect(mush!.priceText).toBe("2/$2.88");
    expect(mush!.multiBuy).toBe(2);
    expect(mush!.normalized.centsPerCanonical).toBe(144);
  });
  it("packs: the size in the name, and cases stay cases", () => {
    const [rice, legs] = read([
      { name: "Sunee Jasmine Rice 5kg", price: 12.99, unit: "ea" },
      { name: "Chicken Leg 18kg", price: 55, unit: "case" },
    ]);
    expect(rice!.parsed.sizeKnown).toBe(true);
    expect(rice!.normalized.centsPerCanonical).toBeCloseTo(259.8, 1);
    expect(legs!.priceText).toBe("$55.00 case");
    expect(legs!.normalized.centsPerCanonical).toBeCloseTo(305.6, 1);
  });
  it("stable ids, the same name twice kept apart, dates as Toronto instants", () => {
    const a = manualRawItems((parse([{ name: "Canola Oil 16L", price: 46.99, unit: "ea" }, { name: "Canola Oil 16L", price: 22.88, unit: "ea" }]) as { ok: true; flyer: never }).flyer);
    expect(a[0]!.id).toBe("m:ethnic-supermarket:2027-01-01:canola oil");
    expect(a[1]!.id).toBe("m:ethnic-supermarket:2027-01-01:canola oil#2");
    expect(a[0]!.valid_from).toBe("2027-01-01T00:00:00-05:00");
    expect(a[0]!.valid_to).toBe("2027-01-07T23:59:59-05:00");
    expect(a[0]!.page_destination_url).toBe(base.flyerUrl);
  });
  it("summer time", () => {
    expect(torontoOffset("2027-07-02")).toBe("-04:00");
    expect(flyerTimes("2027-07-02", "2027-07-08").to).toBe("2027-07-08T23:59:59-04:00");
  });
});
