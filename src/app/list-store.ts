import { type ListOp, describeOp, enqueue, findAdded, newer, readAnswer, remapId } from "@/core/list-outbox";
import type { ListView } from "@/server/list";
import { outbox } from "./outbox-store";

/**
 * The list on this phone: the newest copy seen from the server, plus sending
 * the waiting changes (outbox). Lives outside React so it keeps syncing on
 * every page, and in localStorage so reopening with no signal shows the last
 * synced list, never an older one.
 */
/** Bump when ListView changes shape: an old copy must never be shown by new code. */
const VIEW_KEY = "gt-list-view-v2";
const STUCK_KEY = "gt-list-stuck-v1";
const REQUEST_TIMEOUT_MS = 10_000;
const JSON_HEADERS = { "Content-Type": "application/json" };
/** The app itself answering 500 this often for one change means that change is the problem. */
const MAX_TRIES = 4;

export interface SyncState {
  view: ListView | null;
  /** offline: nothing gets through. server: something answers, but not the app. */
  problem: "offline" | "server" | null;
  /** changes the app keeps failing on, set aside so the rest can sync */
  stuck: ListOp[];
  notice: string | null;
}

const EMPTY: SyncState = { view: null, problem: null, stuck: [], notice: null };
let state: SyncState | null = null;
const listeners = new Set<() => void>();

function load<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: still works for this visit
  }
}

function get(): SyncState {
  return (state ??= { ...EMPTY, view: load<ListView | null>(VIEW_KEY, null), stuck: load<ListOp[]>(STUCK_KEY, []) });
}
function set(patch: Partial<SyncState>) {
  state = { ...get(), ...patch };
  if (patch.view) save(VIEW_KEY, patch.view);
  if (patch.stuck) save(STUCK_KEY, patch.stuck);
  listeners.forEach((l) => l());
}
const show = (view: ListView) => set({ view: newer(get().view, view), problem: null });

function send(op: ListOp): Promise<Response> {
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  switch (op.kind) {
    case "add":
      return fetch("/api/list", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ name: op.name, amount: op.amount ?? undefined }), signal });
    case "check":
      return fetch(`/api/list/${op.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ checked: op.checked }), signal });
    case "amount":
      return fetch(`/api/list/${op.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ amount: op.amount }), signal });
    case "remove":
      return fetch(`/api/list/${op.id}`, { method: "DELETE", signal });
    case "clearDone":
      return fetch(`/api/list${op.ids ? `?ids=${op.ids.filter((i) => i > 0).join(",")}` : ""}`, { method: "DELETE", signal });
  }
}

let flushing: Promise<void> | null = null;
let inFlight: ListOp | null = null;
let tries: { op: ListOp; count: number } | null = null;

const nameOf = (id: number) => get().view?.rows.find((r) => r.id === id)?.name;

/** Send waiting changes in order. Stops at the first one that can't get through. */
async function sendAll() {
  for (;;) {
    const op = outbox.get()[0];
    if (!op) return;
    if ((op.kind === "check" || op.kind === "amount" || op.kind === "remove") && op.id < 0) {
      outbox.set(outbox.get().filter((o) => o !== op)); // its add never made it
      continue;
    }
    inFlight = op;
    let res: Response;
    let body: { view?: ListView; id?: number; error?: string } | null;
    try {
      res = await send(op);
      body = (await res.json().catch(() => null)) as typeof body;
    } catch {
      set({ problem: "offline" }); // no signal (or it timed out): keep it for later
      return;
    } finally {
      inFlight = null;
    }
    const answer = readAnswer(res.status, body);
    if (answer === "retry" || answer === "failing") {
      if (answer === "failing") tries = { op, count: tries?.op === op ? tries.count + 1 : 1 };
      if (answer === "retry" || tries!.count < MAX_TRIES) {
        set({ problem: "server" });
        return;
      }
      outbox.set(outbox.get().filter((o) => o !== op));
      set({ stuck: [...get().stuck, op] });
      continue;
    }
    let rest = outbox.get().filter((o) => o !== op);
    if (answer === "saved" && body?.view) {
      if (op.kind === "add") {
        const id = body.id ?? findAdded(body.view.rows, op.name)?.id;
        if (id) rest = remapId(rest, op.tempId, id);
      }
      show(body.view);
    } else {
      set({ problem: null, ...(answer === "refused" ? { notice: `Couldn't ${describeOp(op, nameOf)}: ${body?.error}` } : {}) });
    }
    outbox.set(rest);
  }
}

let tempSeq = 0;

export const listStore = {
  get,
  getServer: () => EMPTY,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  flush(): Promise<void> {
    return (flushing ??= sendAll().finally(() => {
      flushing = null;
    }));
  },
  /** Send what's waiting, then get the list. */
  async refresh() {
    if (outbox.get().length) await listStore.flush();
    try {
      const res = await fetch("/api/list", { cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      const body = (await res.json().catch(() => null)) as ListView | null;
      if (res.ok && body && Array.isArray(body.rows)) show(body);
      else set({ problem: "server" });
    } catch {
      set({ problem: "offline" });
    }
  },
  queue(...ops: ListOp[]) {
    outbox.set(ops.reduce((q, op) => enqueue(q, op, inFlight), outbox.get()));
    void listStore.flush();
  },
  newTempId: () => -(Date.now() * 100 + (tempSeq++ % 100)),
  offline: () => set({ problem: "offline" }),
  clearNotice: () => set({ notice: null }),
  retryStuck() {
    const ops = get().stuck;
    set({ stuck: [] });
    listStore.queue(...ops);
  },
  discardStuck: () => set({ stuck: [] }),
  describe: (op: ListOp) => describeOp(op, nameOf),
};
