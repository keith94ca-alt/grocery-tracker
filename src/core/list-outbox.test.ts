import { describe, expect, it } from "vitest";
import { type ListOp, applyOps, enqueue, findAdded, newer, putBackOps, readAnswer, remapId } from "./list-outbox";

const rows = [
  { id: 1, name: "Butter", checked: false },
  { id: 2, name: "Bread", checked: true },
];
const make = (id: number, name: string) => ({ id, name, checked: false });

describe("applyOps", () => {
  it("shows waiting changes on top of the server copy", () => {
    const ops: ListOp[] = [
      { kind: "add", tempId: -5, name: "Milk" },
      { kind: "check", id: 1, checked: true },
      { kind: "check", id: -5, checked: true },
    ];
    expect(applyOps(rows, ops, make)).toEqual([
      { id: 1, name: "Butter", checked: true },
      { id: 2, name: "Bread", checked: true },
      { id: -5, name: "Milk", checked: true },
    ]);
  });
  it("is safe to re-apply what the server already has", () => {
    const server = [...rows, { id: 9, name: "milk", checked: false }];
    expect(applyOps(server, [{ kind: "add", tempId: -5, name: "Milk" }], make)).toHaveLength(3);
    expect(applyOps(rows, [{ kind: "remove", id: 77 }], make)).toEqual(rows);
  });
  it("clears ticked rows", () => {
    expect(applyOps(rows, [{ kind: "clearDone" }], make).map((r) => r.id)).toEqual([1]);
  });
});

describe("enqueue", () => {
  it("keeps only the last tick for a row", () => {
    let q: ListOp[] = [];
    q = enqueue(q, { kind: "check", id: 1, checked: true });
    q = enqueue(q, { kind: "check", id: 1, checked: false });
    expect(q).toEqual([{ kind: "check", id: 1, checked: false }]);
  });
  it("forgets an offline add that's removed before it was sent", () => {
    let q: ListOp[] = [{ kind: "add", tempId: -5, name: "Milk" }, { kind: "check", id: -5, checked: true }];
    q = enqueue(q, { kind: "remove", id: -5 });
    expect(q).toEqual([]);
  });
  it("keeps a remove for an add that's already being sent", () => {
    const add: ListOp = { kind: "add", tempId: -5, name: "Milk" };
    expect(enqueue([add], { kind: "remove", id: -5 }, add)).toEqual([add, { kind: "remove", id: -5 }]);
  });
  it("a remove replaces earlier ticks of the same row", () => {
    const q = enqueue([{ kind: "check", id: 1, checked: true }], { kind: "remove", id: 1 });
    expect(q).toEqual([{ kind: "remove", id: 1 }]);
  });
});

describe("remapId / findAdded", () => {
  it("points later changes at the saved row", () => {
    const q: ListOp[] = [{ kind: "check", id: -5, checked: true }, { kind: "remove", id: 3 }];
    expect(remapId(q, -5, 42)).toEqual([{ kind: "check", id: 42, checked: true }, { kind: "remove", id: 3 }]);
    expect(findAdded([...rows, { id: 42, name: "Milk", checked: false }], " milk ")?.id).toBe(42);
  });
});

describe("clear only what was on the screen", () => {
  it("leaves rows ticked on the other phone", () => {
    const two = [...rows, { id: 3, name: "Eggs", checked: true }];
    expect(applyOps(two, [{ kind: "clearDone", ids: [2] }], make).map((r) => r.id)).toEqual([1, 3]);
    expect(remapId([{ kind: "clearDone", ids: [-5, 2] }], -5, 42)).toEqual([{ kind: "clearDone", ids: [42, 2] }]);
  });
});

describe("putBackOps", () => {
  it("adds removed rows again, ticked if they were", () => {
    let n = 0;
    expect(putBackOps(rows, () => --n)).toEqual([
      { kind: "add", tempId: -1, name: "Butter" },
      { kind: "add", tempId: -2, name: "Bread" },
      { kind: "check", id: -2, checked: true },
    ]);
  });
});

describe("newer", () => {
  const a = { updatedAt: "2026-12-22T10:00:00.000Z" };
  const b = { updatedAt: "2026-12-22T10:00:05.000Z" };
  it("never goes back to an older copy", () => {
    expect(newer(b, a)).toBe(b);
    expect(newer(a, b)).toBe(b);
    expect(newer(null, a)).toBe(a);
  });
});

describe("readAnswer", () => {
  it.each([
    [200, { view: {} }, "saved"], [404, { error: "gone" }, "gone"], [400, { error: "bad" }, "refused"], [500, { error: "oops" }, "failing"],
    [200, null, "retry"], [502, null, "retry"], [429, null, "retry"], [403, null, "retry"],
  ])("%i -> %s", (status, body, r) => expect(readAnswer(status, body)).toBe(r));
});

describe("amounts", () => {
  const two = { quantity: 2, unit: "each" as const };
  it("show at once, keep only the last tap, and follow an offline add to its real id", () => {
    let q: ListOp[] = [{ kind: "add", tempId: -5, name: "Milk" }];
    q = enqueue(q, { kind: "amount", id: -5, amount: two });
    q = enqueue(q, { kind: "amount", id: -5, amount: { quantity: 3, unit: "each" } });
    expect(q).toHaveLength(2);
    expect(applyOps(rows, q, make).at(-1)).toMatchObject({ name: "Milk", amount: { quantity: 3 } });
    expect(remapId(q, -5, 42)[1]).toMatchObject({ kind: "amount", id: 42 });
  });
  it("come back with Undo", () => expect(putBackOps([{ id: 1, name: "Milk", checked: false, amount: two }], () => -1)).toEqual([{ kind: "add", tempId: -1, name: "Milk", amount: two }]));
});
