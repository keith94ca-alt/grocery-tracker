import { NextResponse } from "next/server";
import { parseManualFlyer } from "@/core/manual-flyer";
import { importManualFlyer, manualFlyerStatus } from "@/server/manual-flyers";

export const dynamic = "force-dynamic";

/**
 * Flyers that aren't on Flipp, read elsewhere and posted here (the weekly
 * Ethnic Supermarket job). When FLYER_IMPORT_TOKEN is set, posts need it as a
 * bearer token.
 */
function allowed(request: Request): boolean {
  const token = process.env.FLYER_IMPORT_TOKEN;
  return !token || request.headers.get("authorization") === `Bearer ${token}`;
}

export async function GET() {
  return NextResponse.json(await manualFlyerStatus());
}

export async function POST(request: Request) {
  if (!allowed(request)) return NextResponse.json({ error: "Wrong or missing token." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send a JSON body." }, { status: 400 });
  }
  const parsed = parseManualFlyer(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    return NextResponse.json(await importManualFlyer(parsed.flyer));
  } catch (e) {
    console.error("manual flyer import failed", e);
    return NextResponse.json({ error: "Import failed." }, { status: 500 });
  }
}
