/**
 * List changes made with no signal (at the back of Costco) are kept on the
 * phone and sent in order when the connection comes back. The screen always
 * shows the last server copy with the waiting changes applied on top.
 */

export type ListOp =
  | { kind: "add"; tempId: number; name: string }
  | { kind: "check"; id: number; checked: boolean }
  | { kind: "remove"; id: number }
  | { kind: "clearDone" };

export interface OutboxRow {
  id: number;
  name: string;
  checked: boolean;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The server's rows with the waiting changes applied. Safe to re-apply changes the server already has. */
export function applyOps<R extends OutboxRow>(rows: R[], ops: ListOp[], makeRow: (tempId: number, name: string) => R): R[] {
  let out = rows;
  for (const op of ops) {
    switch (op.kind) {
      case "add":
        if (!out.some((r) => r.id === op.tempId || (!r.checked && same(r.name, op.name)))) out = [...out, makeRow(op.tempId, op.name)];
        break;
      case "check":
        out = out.map((r) => (r.id === op.id ? { ...r, checked: op.checked } : r));
        break;
      case "remove":
        out = out.filter((r) => r.id !== op.id);
        break;
      case "clearDone":
        out = out.filter((r) => !r.checked);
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
  if (op.kind === "check") return [...ops.filter((o) => !(o.kind === "check" && o.id === op.id && o !== inFlight)), op];
  if (op.kind === "remove") {
    const pendingAdd = ops.some((o) => o.kind === "add" && o.tempId === op.id && o !== inFlight);
    const rest = ops.filter((o) => o === inFlight || !((o.kind === "check" || o.kind === "remove") && o.id === op.id));
    // Removing something that was never sent: forget it entirely.
    return pendingAdd ? rest.filter((o) => !(o.kind === "add" && o.tempId === op.id)) : [...rest, op];
  }
  return [...ops, op];
}

/** Once an offline add is saved, later changes to it use its real id. */
export function remapId(ops: ListOp[], tempId: number, realId: number): ListOp[] {
  return ops.map((o) => ((o.kind === "check" || o.kind === "remove") && o.id === tempId ? { ...o, id: realId } : o));
}

/** Find the row an add created in the server's answer. */
export function findAdded<R extends OutboxRow>(rows: R[], name: string): R | undefined {
  return rows.find((r) => !r.checked && same(r.name, name)) ?? rows.find((r) => same(r.name, name));
}
