import "server-only";

// One queue for the whole process, however many bundles import this file.
const g = globalThis as unknown as { __writeQueue?: Promise<unknown> };

/**
 * Run writes that check first and then write ("is it already on the list?")
 * one at a time, so two phones tapping at once can't both see "no".
 * Not re-entrant: never call it from inside itself.
 */
export function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = (g.__writeQueue ?? Promise.resolve()).then(fn);
  g.__writeQueue = run.catch(() => undefined);
  return run;
}
