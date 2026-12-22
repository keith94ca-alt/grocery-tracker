/**
 * List changes made with no signal (at the back of Costco) are kept on the
 * phone and sent in order when the connection comes back. The screen always
 * shows the last server copy with the waiting changes applied on top.
 */
import type { Amount } from "./quantity";

export type ListOp =
  | { kind: "add"; tempId: number; name: string; amount?: Amount | null }
  /** how much to buy */
  | { kind: "amount"; id: number; amount: Amount }
  | { kind: "check"; id: number; checked: boolean }
  | { kind: "remove"; id: number }
  /** ids: the ticked rows that were on the screen (older queued changes have none: all ticked) */
  | { kind: "clearDone"; ids?: number[] };

export interface OutboxRow {
  id: number;
  name: string;
  checked: boolean;
  /** how much to buy; null or missing = not set */
  amount?: Amount | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The server's rows with the waiting changes applied. Safe to re-apply changes the server already has. */
export function applyOps<R extends OutboxRow>(rows: R[], ops: ListOp[], makeRow: (tempId: number, name: string, amount: Amount | null) => R): R[] {
  let out = rows;
  for (const op of ops) {
    switch (op.kind) {
      case "add":
        if (!out.some((r) => r.id === op.tempId || (!r.checked && same(r.name, op.name)))) out = [...out, makeRow(op.tempId, op.name, op.amount ?? null)];
        break;
      case "check":
        out = out.map((r) => (r.id === op.id ? { ...r, checked: op.checked } : r));
        break;
      case "amount":
        out = out.map((r) => (r.id === op.id ? { ...r, amount: op.amount } : r));
        break;
      case "remove":
        out = out.filter((r) => r.id !== op.id);
        break;
      case "clearDone":
        out = out.filter((r) => !(r.checked && (!op.ids || op.ids.includes(r.id))));
        break;
    }
  }
  return out;
}

/**
 * Add a change to the queue, dropping the ones it makes pointless. `inFlight`
 * is the change being sent right now: it can't be taken back, so later
 * changes to it are kept (and pointed at its real id once it's saved).
 */
export function enqueue(ops: ListOp[], op: ListOp, inFlight: ListOp | null = null): ListOp[] {
  if (op.kind === "check" || op.kind === "amount") return [...ops.filter((o) => !(o.kind === op.kind && o.id === op.id && o !== inFlight)), op];
  if (op.kind === "remove") {
    const pendingAdd = ops.some((o) => o.kind === "add" && o.tempId === op.id && o !== inFlight);
    const rest = ops.filter((o) => o === inFlight || !((o.kind === "check" || o.kind === "amount" || o.kind === "remove") && o.id === op.id));
    // Removing something that was never sent: forget it entirely.
    return pendingAdd ? rest.filter((o) => !(o.kind === "add" && o.tempId === op.id)) : [...rest, op];
  }
  return [...ops, op];
}

/** Once an offline add is saved, later changes to it use its real id. */
export function remapId(ops: ListOp[], tempId: number, realId: number): ListOp[] {
  return ops.map((o) => {
    if ((o.kind === "check" || o.kind === "amount" || o.kind === "remove") && o.id === tempId) return { ...o, id: realId };
    if (o.kind === "clearDone" && o.ids?.includes(tempId)) return { ...o, ids: o.ids.map((i) => (i === tempId ? realId : i)) };
    return o;
  });
}

/** Undo a remove or Clear: add the rows again, ticked if they were. */
export function putBackOps(rows: OutboxRow[], newTempId: () => number): ListOp[] {
  return rows.flatMap((r) => {
    const tempId = newTempId();
    const add: ListOp = { kind: "add", tempId, name: r.name, ...(r.amount ? { amount: r.amount } : {}) };
    return r.checked ? [add, { kind: "check", id: tempId, checked: true } satisfies ListOp] : [add];
  });
}

/** What a change was, for "Couldn't save: …". */
export function describeOp(op: ListOp, nameOf: (id: number) => string | undefined): string {
  switch (op.kind) {
    case "add":
      return `add ${op.name}`;
    case "check":
      return `${op.checked ? "tick" : "un-tick"} ${nameOf(op.id) ?? "an item"}`;
    case "amount":
      return `change how much ${nameOf(op.id) ?? "of an item"} to buy`;
    case "remove":
      return `remove ${nameOf(op.id) ?? "an item"}`;
    case "clearDone":
      return "clear the ticked items";
  }
}

/** The copy to show: the newest one. A slow answer or a page kept for offline use never replaces a newer list. */
export function newer<V extends { updatedAt: string }>(a: V | null, b: V | null): V | null {
  if (!a || !b) return a ?? b;
  return b.updatedAt > a.updatedAt ? b : a;
}

export type SendResult = "saved" | "gone" | "refused" | "retry" | "failing";

/**
 * What an answer to a change means. Only an answer from our own app counts: a
 * tunnel's 403/429/502 page or a Wi-Fi login page says nothing about the change.
 */
export function readAnswer(status: number, body: unknown): SendResult {
  const o = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  if (status >= 200 && status < 300 && "view" in o) return "saved";
  if (typeof o.error !== "string") return "retry";
  if (status === 404) return "gone";
  if (status === 400) return "refused";
  return status === 500 ? "failing" : "retry";
}

/** Find the row an add created in the server's answer. */
export function findAdded<R extends OutboxRow>(rows: R[], name: string): R | undefined {
  return rows.find((r) => !r.checked && same(r.name, name)) ?? rows.find((r) => same(r.name, name));
}
