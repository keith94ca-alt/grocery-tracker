import { describe, expect, it } from "vitest";
import { type DealInput, type DigestStore, type DigestSub, digestPayload, digestText, inDigestWindow, pickDeals, runDigest } from "./push-digest";
import { type Baseline, judge } from "./verdict";

const baseline = (cents: number): Baseline => ({ kind: "mass", centsPerCanonical: cents, storeName: "Costco", paidOn: "2026-12-01", stale: false });
const product = (name: string, storeName: string, flyerCents: number, usualCents: number | null): DealInput => ({
  name,
  best: { storeName, judgement: judge({ kind: "mass", centsPerCanonical: flyerCents }, usualCents === null ? null : baseline(usualCents)) },
});

describe("pickDeals", () => {
  it("keeps only good verdicts (5%+ under the usual price), biggest saving first", () => {
    const deals = pickDeals([
      product("Butter", "Costco", 850, 1000), // −15%
      product("Chicken thighs", "No Frills", 780, 1000), // −22%
      product("Eggs", "Metro", 970, 1000), // −3%: about the same
      product("Rice", "Metro", 1200, 1000), // +20%: skip
      product("Saffron", "Metro", 500, null), // never bought at a regular price: new
      { name: "Nothing on special", best: null },
    ]);
    expect(deals.map((d) => d.name)).toEqual(["Chicken thighs", "Butter"]);
    expect(deals[0]).toMatchObject({ storeName: "No Frills" });
    expect(deals[0]!.delta).toBeCloseTo(-0.22);
  });

  it("counts exactly 5% off as good (the band edge)", () => {
    expect(pickDeals([product("Milk", "Metro", 950, 1000)])).toHaveLength(1);
  });
});

describe("digest text", () => {
  it("lists up to three deals, then an ellipsis", () => {
    const deals = pickDeals([
      product("Chicken thighs", "No Frills", 780, 1000),
      product("Butter", "Costco", 850, 1000),
      product("Eggs", "Metro", 900, 1000),
      product("Milk", "Food Basics", 940, 1000),
    ]);
    expect(digestText(deals)).toBe("4 good deals: Chicken thighs −22% at No Frills, Butter −15% at Costco, Eggs −10% at Metro…");
    expect(digestPayload(deals)).toMatchObject({ title: "Thursday deals", url: "/specials" });
  });

  it("says deal, not deals, for one", () => {
    expect(digestText(pickDeals([product("Butter", "Costco", 850, 1000)]))).toBe("1 good deal: Butter −15% at Costco");
  });

  it("has nothing to say when there are no good deals", () => {
    expect(digestText([])).toBeNull();
    expect(digestPayload(pickDeals([product("Eggs", "Metro", 990, 1000)]))).toBeNull();
  });
});

describe("inDigestWindow", () => {
  it("is Thursday and Friday of the flyer week", () => {
    expect(inDigestWindow("2026-12-31", "2026-12-31")).toBe(true);
    expect(inDigestWindow("2026-12-31", "2027-01-01")).toBe(true);
    expect(inDigestWindow("2026-12-31", "2027-01-02")).toBe(false);
    expect(inDigestWindow("2026-12-31", "2026-12-30")).toBe(false);
  });
});

/** Stands in for the database: survives between runs like the real table does. */
function memoryStore(subs: DigestSub[]) {
  const rows = new Map(subs.map((s) => [s.id, { ...s }]));
  const store: DigestStore = {
    due: async (week) => [...rows.values()].filter((r) => r.lastDigestWeek !== week).map((r) => ({ ...r })),
    claim: async (id, week) => {
      const r = rows.get(id);
      if (!r || r.lastDigestWeek === week) return false;
      r.lastDigestWeek = week;
      return true;
    },
    release: async (id, previous) => {
      const r = rows.get(id);
      if (r) r.lastDigestWeek = previous;
    },
    drop: async (id) => void rows.delete(id),
  };
  return { store, rows };
}

const DEALS = pickDeals([product("Chicken thighs", "No Frills", 780, 1000)]);

describe("runDigest", () => {
  it("sends one digest per phone per week, however often it runs", async () => {
    const { store } = memoryStore([
      { id: 1, lastDigestWeek: null },
      { id: 2, lastDigestWeek: "2026-12-24" },
    ]);
    const sent: number[] = [];
    const send = async (s: DigestSub) => (sent.push(s.id), "sent" as const);
    const first = await runDigest({ week: "2026-12-31", deals: DEALS, store, send });
    const rerun = await runDigest({ week: "2026-12-31", deals: DEALS, store, send });
    expect(first.sent).toBe(2);
    expect(rerun.sent).toBe(0);
    expect(sent).toEqual([1, 2]);
    // next week: again, once
    await runDigest({ week: "2027-01-07", deals: DEALS, store, send });
    await runDigest({ week: "2027-01-07", deals: DEALS, store, send });
    expect(sent).toEqual([1, 2, 1, 2]);
  });

  it("doesn't send twice when two runs overlap", async () => {
    const { store } = memoryStore([{ id: 1, lastDigestWeek: null }]);
    let sends = 0;
    const send = async () => (sends++, "sent" as const);
    await Promise.all([runDigest({ week: "2026-12-31", deals: DEALS, store, send }), runDigest({ week: "2026-12-31", deals: DEALS, store, send })]);
    expect(sends).toBe(1);
  });

  it("sends nothing and marks nothing when there are no good deals", async () => {
    const { store, rows } = memoryStore([{ id: 1, lastDigestWeek: null }]);
    let sends = 0;
    const r = await runDigest({ week: "2026-12-31", deals: [], store, send: async () => (sends++, "sent" as const) });
    expect(r).toMatchObject({ deals: 0, sent: 0 });
    expect(sends).toBe(0);
    expect(rows.get(1)!.lastDigestWeek).toBeNull();
  });

  it("drops subscriptions the push service says are gone", async () => {
    const { store, rows } = memoryStore([
      { id: 1, lastDigestWeek: null },
      { id: 2, lastDigestWeek: null },
    ]);
    const r = await runDigest({ week: "2026-12-31", deals: DEALS, store, send: async (s) => (s.id === 1 ? "gone" : "sent") });
    expect(r).toMatchObject({ sent: 1, dropped: 1 });
    expect([...rows.keys()]).toEqual([2]);
  });

  it("retries a phone whose send failed on the next run", async () => {
    const { store } = memoryStore([{ id: 1, lastDigestWeek: "2026-12-24" }]);
    const outcomes = ["failed", "sent"] as const;
    let i = 0;
    const send = async () => outcomes[i++]!;
    expect((await runDigest({ week: "2026-12-31", deals: DEALS, store, send })).failed).toBe(1);
    expect((await runDigest({ week: "2026-12-31", deals: DEALS, store, send })).sent).toBe(1);
    expect((await runDigest({ week: "2026-12-31", deals: DEALS, store, send })).sent).toBe(0);
  });
});
