import { NextResponse } from "next/server";
import { ImportBlockedError, importFromV1 } from "@/server/import";
import { V1SourceError } from "@/server/v1-source";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let replace = false;
  try {
    const body = (await request.json()) as { replace?: unknown };
    replace = body.replace === true;
  } catch {
    // no body: plain import
  }
  try {
    return NextResponse.json(await importFromV1({ replace }));
  } catch (e) {
    if (e instanceof ImportBlockedError) return NextResponse.json({ error: e.message }, { status: 409 });
    if (e instanceof V1SourceError) return NextResponse.json({ error: e.message }, { status: 404 });
    console.error("v1 import failed", e);
    return NextResponse.json({ error: "Import failed. Nothing was changed." }, { status: 500 });
  }
}
