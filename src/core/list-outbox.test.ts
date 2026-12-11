import { describe, expect, it } from "vitest";
import { type ListOp, applyOps, enqueue, findAdded, remapId } from "./list-outbox";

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
