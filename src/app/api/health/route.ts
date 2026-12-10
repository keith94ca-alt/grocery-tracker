import { NextResponse } from "next/server";
import { getCounts } from "@/server/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ ok: true, version: process.env.npm_package_version ?? null, counts: await getCounts() });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 503 });
  }
}
