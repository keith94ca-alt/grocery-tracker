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
const SIZE_RE = /\d+(?:\.\d+)?\s*(?:kg|g|lb|lbs|l|ml|oz|pk|pack|ct|count)s?\b/gi;

export function keywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(SIZE_RE, "")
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

const JOINERS = new Set(["or", "and", "&"]);

/** The flyer name's words in order, sizes and symbols (® ™ .) removed, "or"/"and" kept. */
function orderedTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(SIZE_RE, " ")
    .split(/[\s,/()]+/)
    .map((t) => t.replace(/[^a-z0-9%&'-]/g, ""))
    .filter(Boolean);
}

/**
 * The product's name appears as a phrase in the flyer name: its words in
 * order and next to each other, or separated only by an alternative
 * ("Chicken Breasts or Thighs" is a Chicken Thighs offer). Long marketing
 * names ("Maple Leaf Prime Raised Without Antibiotics ... Chicken Breast
 * Value Pack") are still the product; scattered words in a bundle listing
 * ("Salted Caramels ... Butter Cookies") are not.
 */
export function phraseMatches(flyerName: string, productName: string): boolean {
  const want = cachedKeywords(productName);
  if (want.length < 2) return false;
  const toks = orderedTokens(flyerName);
  const from = (k: number, pos: number): boolean => {
    if (k === want.length) return true;
    for (let m = pos + 1; m < toks.length && m <= pos + 4; m++) {
      if (!wordMatches(want[k]!, toks[m]!)) continue;
      const gap = toks.slice(pos + 1, m);
      if (gap.length === 0 || JOINERS.has(gap[gap.length - 1]!)) {
        if (from(k + 1, m)) return true;
      }
    }
    return false;
  };
  return toks.some((t, i) => wordMatches(want[0]!, t) && from(1, i));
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

/** Words that turn what comes before them into something else: tortilla CHIPS, butter COOKIES, tomato SOUP. */
const TAILS = new Set([
  "chips", "chip", "crisps", "crackers", "cookies", "cookie", "candy", "candies", "fudge", "caramels", "sauce", "soup", "juice", "cake", "cakes",
  "pie", "pies", "tarts", "tart", "popcorn", "seasoning", "dip", "drink", "drinks", "shampoo", "broth",
]);
/** Words that turn what comes after them into something else: PEANUT butter, ICE cream. */
const HEADS: Record<string, string[]> = { butter: ["peanut", "almond", "cashew", "apple", "cookie"], cream: ["ice", "shaving", "hand"], milk: ["coconut", "almond", "oat", "soy"] };
/** Sweets named after an ingredient, wherever they appear in the name. */
const SWEETS = ["fudge", "caramels"];

/** Every place the product's main word appears, it's part of some other product's name. */
function isSomethingElse(flyerName: string, productName: string): boolean {
  const product = cachedKeywords(productName);
  const main = product[product.length - 1]!;
  const own = (w: string) => product.some((p) => wordMatches(p, w));
  if (cachedKeywords(flyerName).some((w) => SWEETS.includes(w) && !own(w))) return true;
  const parts = flyerName.split(/[,/()]|\bor\b/i).map(orderedTokens);
  let seen = false;
  for (const toks of parts) {
    for (let i = 0; i < toks.length; i++) {
      if (!wordMatches(main, toks[i]!)) continue;
      seen = true;
      const next = toks[i + 1];
      const prev = toks[i - 1];
      const other = (next && TAILS.has(next) && !own(next)) || (prev && HEADS[main]?.includes(prev) && !own(prev));
      if (!other) return false;
    }
  }
  return seen;
}

/** True if the flyer item `flyerName` is plausibly the product `productName`. */
export function matchesProduct(flyerName: string, productName: string): boolean {
  const flyer = cachedKeywords(flyerName);
  const product = cachedKeywords(productName);
  if (flyer.length === 0 || product.length === 0) return false;
  if (isSomethingElse(flyerName, productName)) return false;

  // 1. Full containment in at least one direction.
  const productInFlyer = containsAll(product, flyer);
  const flyerInProduct = containsAll(flyer, product);
  if (!productInFlyer && !flyerInProduct) return false;

  // Broad one-word products ("Bread", "Butter") match anything containing them.
  if (product.length <= 1) return true;

  // The product's name as a phrase in a long flyer name overrides the
  // similarity checks below, which otherwise reject long marketing names.
  const asPhrase = () => productInFlyer && phraseMatches(flyerName, productName);

  // 2. Jaccard similarity.
  const intersect = product.filter((p) => flyer.some((f) => wordMatches(p, f))).length;
  const union = product.length + flyer.length - intersect;
  const threshold = product.length <= 2 ? 0.25 : 0.35;
  if (union === 0 || intersect / union < threshold) return asPhrase();

  // 3. For specific products (3+ keywords), too many extra flyer words means a
  //    different product, unless the extras are just descriptors.
  if (product.length >= 3 && productInFlyer && !flyerInProduct && intersect / flyer.length < 0.4) {
    const extras = flyer.filter((f) => !product.some((p) => wordMatches(p, f)));
    if (!extras.every((e) => DESCRIPTORS.has(e))) return asPhrase();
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
