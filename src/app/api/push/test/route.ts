import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/server/http";
import { sendTest } from "@/server/push";

export const dynamic = "force-dynamic";

/** Settings' test button: { endpoint }. Sends now; doesn't count toward the weekly digest. */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    return NextResponse.json(await sendTest(body.endpoint));
  } catch (e) {
    return errorResponse(e);
  }
}
