import { NextResponse } from "next/server";
import { productCode } from "@/core/barcode";

/**
 * A name to suggest for a barcode nobody has named yet, from Open Food Facts
 * (free, open data, no key). Only a suggestion: it can come back empty, slow
 * or not at all, and the page never waits for it.
 */
const cache = new Map<string, { name: string | null; size: string | null }>();
const TIMEOUT_MS = 2500;

export async function GET(req: Request) {
  const code = productCode(new URL(req.url).searchParams.get("code") ?? "");
  if (!code) return NextResponse.json({ name: null, size: null }, { status: 400 });
  const hit = cache.get(code);
  if (hit) return NextResponse.json(hit);
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_en,brands,quantity`, {
      headers: { "User-Agent": "GroceryTracker/2 (household app)" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const j = (await res.json()) as { status?: number; product?: { product_name?: string; product_name_en?: string; brands?: string; quantity?: string } };
    const p = j.status === 1 ? j.product : undefined;
    const base = (p?.product_name_en || p?.product_name || "").trim();
    const brand = (p?.brands ?? "").split(",")[0]!.trim();
    const name = base ? (brand && !base.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${base}` : base).slice(0, 80) : null;
    const out = { name, size: p?.quantity?.trim() || null };
    if (cache.size > 500) cache.clear();
    cache.set(code, out);
    return NextResponse.json(out);
  } catch {
    // no signal, slow, or down: no suggestion (not cached, so it's tried again next time)
    return NextResponse.json({ name: null, size: null });
  }
}
