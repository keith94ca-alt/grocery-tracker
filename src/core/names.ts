/**
 * One idea of "the same name" everywhere: adding, renaming, importing and
 * restoring. SQLite's lower() only knows plain letters, so names are compared
 * here and never in SQL ("Crème" = "CRÈME" = "creme").
 */

/** Tidy a typed name: no control characters, single spaces. */
export function cleanName(name: string): string {
  return name.replace(/[\p{Cc}\u200b\ufeff]/gu, " ").trim().replace(/\s+/g, " ");
}

/** Identity of an item name: case, accents and spacing don't matter. */
export function nameKey(name: string): string {
  return cleanName(name).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Identity of a store name: punctuation doesn't matter either ("Sobey's" = "Sobeys", "St." = "St"). */
export function storeKey(name: string): string {
  return nameKey(name).replace(/[.'’`]/g, "").replace(/\s+/g, " ").trim();
}

/** Like nameKey but singular and plural are the same ("Egg" = "Eggs"). Only for finding an item that exists. */
export function looseKey(name: string): string {
  return nameKey(name)
    .split(" ")
    .map((w) => {
      if (w.length < 3 || /(ss|us|is)$/.test(w)) return w;
      if (/ies$/.test(w) && w.length > 4) return `${w.slice(0, -3)}y`;
      if (/(oes|xes|ches|shes|sses)$/.test(w)) return w.slice(0, -2);
      return w.endsWith("s") ? w.slice(0, -1) : w;
    })
    .join(" ");
}

/** The entry with this name: an exact (case/accent-insensitive) match first, then singular/plural. */
export function findByName<T extends { name: string }>(rows: T[], name: string, { loose = false } = {}): T | undefined {
  const key = nameKey(name);
  if (!key) return undefined;
  const exact = rows.find((r) => nameKey(r.name) === key);
  if (exact || !loose) return exact;
  const l = looseKey(name);
  return rows.find((r) => looseKey(r.name) === l);
}
