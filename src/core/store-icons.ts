/**
 * Store icons: Flipp's merchant logo when we've seen one for that store,
 * otherwise a monogram ("Stemmlers" -> S, "Gerber meats" -> GM).
 */

/** "T&T Supermarket" -> "ttsupermarket", "No Frills" -> "nofrills". */
export function logoKey(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
}

/**
 * Logo URL for a store name. Exact match first; otherwise a prefix match in
 * either direction ("T&T" ~ "T&T Supermarket", "Walmart Supercentre" ~ "Walmart")
 * when the shorter name has at least 4 letters, so "Metro" never matches "Metropolitan".
 */
export function findLogo(logos: Record<string, string>, storeName: string): string | null {
  const key = logoKey(storeName);
  if (!key) return null;
  if (logos[key]) return logos[key];
  let best: { url: string; len: number } | null = null;
  for (const [k, url] of Object.entries(logos)) {
    const [short, long] = k.length <= key.length ? [k, key] : [key, k];
    if (short.length < 4 || !long.startsWith(short)) continue;
    if (!best || k.length < best.len) best = { url, len: k.length };
  }
  return best?.url ?? null;
}

/** Up to two initials: "Gerber meats" -> "GM", "Stemmlers" -> "S", "T&T" -> "TT". */
export function monogram(name: string): string {
  const words = name.trim().split(/[\s&+\-/]+/).filter((w) => /[a-z0-9]/i.test(w));
  const letters = words.slice(0, 2).map((w) => w.match(/[a-z0-9]/i)![0]!.toUpperCase());
  return letters.join("") || "?";
}

/** Calm background tones for monograms (verdict colours stay reserved). */
export const MONOGRAM_TONES = ["#e6ddcc", "#dbe3dc", "#e1dde8", "#eadbd5", "#d9e2ea", "#e8e2c9"];

export function monogramTone(name: string): string {
  let h = 0;
  for (const ch of logoKey(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return MONOGRAM_TONES[h % MONOGRAM_TONES.length]!;
}
