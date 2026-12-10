/**
 * Matching flyer item names to the household's products.
 *
 * Ported from v1 (lib/flipp.ts matchesTrackedItem), whose thresholds were tuned
 * on real flyers. v2 adds `flyerKey` so a "wrong product" decision can be
 * remembered across weeks: Flipp item IDs change every week, names don't.
 */

const NOISE_WORDS = new Set([
  "the", "and", "or", "with", "from", "for", "per", "new", "our",
  // marketing filler that never describes the product
  "brand", "store",
  // brand-name fragments that don't help distinguish products
  "gay", "lea",
]);

const DESCRIPTORS = new Set([
  "boneless", "skinless", "organic", "free", "range", "natural", "fresh",
  "lean", "extra", "whole", "low", "fat", "reduced", "sodium", "salt",
  "large", "jumbo", "thin", "thick", "premium", "grade", "fancy", "pure",
  "wild", "farm", "grass", "fed", "prime", "choice", "select", "strip",
  "halal", "kosher", "probiotic", "lactose", "unsalted", "salted",
  "plain", "original", "classic", "traditional", "homestyle",
]);

/**
 * Meaningful keywords of a product name: sizes and noise words removed,
 * descriptors kept ("Whole Milk" must not match "Skim Milk").
 */
export function keywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/\d+(?:\.\d+)?\s*(?:kg|g|lb|lbs|l|ml|oz|pk|pack|ct|count)s?\b/gi, "")
    // split on spaces/punctuation, but keep hyphens (Coca-Cola) and % (3.2%)
    .split(/[\s,/()&]+/)
    .filter((w) => w.length > 1 && !/^\d+$/.test(w) && !NOISE_WORDS.has(w));
  return [...new Set(words)];
}

/** Singular/plural tolerant: "drumstick" ~ "drumsticks", but not "steak" ~ "beefsteak". */
export function wordMatches(a: string, b: string): boolean {
  if (a === b) return true;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return longer.includes(shorter) && shorter.length / longer.length >= 0.8;
}

function containsAll(needles: string[], hay: string[]): boolean {
  return needles.every((n) => hay.some((h) => wordMatches(n, h)));
}

// Every product is matched against every flyer item on each list refresh, so
// remember keyword lists instead of re-tokenizing the same names.
const keywordCache = new Map<string, string[]>();
function cachedKeywords(text: string): string[] {
  let k = keywordCache.get(text);
  if (!k) {
    if (keywordCache.size > 20_000) keywordCache.clear();
    k = keywords(text);
    keywordCache.set(text, k);
  }
  return k;
}

/** True if the flyer item `flyerName` is plausibly the product `productName`. */
export function matchesProduct(flyerName: string, productName: string): boolean {
  const flyer = cachedKeywords(flyerName);
  const product = cachedKeywords(productName);
  if (flyer.length === 0 || product.length === 0) return false;

  // 1. Full containment in at least one direction.
  const productInFlyer = containsAll(product, flyer);
  const flyerInProduct = containsAll(flyer, product);
  if (!productInFlyer && !flyerInProduct) return false;

  // Broad one-word products ("Bread", "Butter") match anything containing them.
  if (product.length <= 1) return true;

  // 2. Jaccard similarity.
  const intersect = product.filter((p) => flyer.some((f) => wordMatches(p, f))).length;
  const union = product.length + flyer.length - intersect;
  const threshold = product.length <= 2 ? 0.25 : 0.35;
  if (union === 0 || intersect / union < threshold) return false;

  // 3. For specific products (3+ keywords), too many extra flyer words means a
  //    different product, unless the extras are just descriptors.
  if (product.length >= 3 && productInFlyer && !flyerInProduct && intersect / flyer.length < 0.4) {
    const extras = flyer.filter((f) => !product.some((p) => wordMatches(p, f)));
    if (!extras.every((e) => DESCRIPTORS.has(e))) return false;
  }
  return true;
}

/**
 * Stable identity for a flyer item's name, used to remember match decisions
 * across weeks: lower-case keywords, sorted. "Maple Leaf Bacon 375 g" and
 * "maple leaf BACON, 375g" get the same key.
 */
export function flyerKey(flyerName: string): string {
  return keywords(flyerName).sort().join(" ");
}
