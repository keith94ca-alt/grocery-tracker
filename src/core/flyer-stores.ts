/**
 * Flipp returns every merchant near the postal code: pharmacies, Princess Auto,
 * EB Games... Grocery chains are included by default; the household can change
 * the selection in Settings.
 */
const GROCERY_CHAINS = [
  "no frills", "freshco", "walmart", "loblaws", "metro", "farm boy", "costco", "real canadian superstore",
  "food basics", "fortinos", "zehrs", "sobeys", "giant tiger", "your independent grocer", "foodland",
  "t&t", "longos", "longo's", "wholesale club", "adonis", "ethnic supermarket",
];

export function isDefaultFlyerStore(merchant: string): boolean {
  const m = merchant.toLowerCase();
  return GROCERY_CHAINS.some((c) => m === c || m.startsWith(`${c} `) || m.includes(c));
}

/** Included stores: the saved selection if there is one, otherwise the defaults. */
export function includedFlyerStores(seen: string[], saved: string[] | null): Set<string> {
  return new Set(saved ?? seen.filter(isDefaultFlyerStore));
}
