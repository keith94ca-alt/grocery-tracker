import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/server/http";
import { maybeSendWeeklyDigest } from "@/server/push";

export const dynamic = "force-dynamic";

/**
 * Run the weekly send now, exactly as the scheduler does after a flyer refresh
 * (same once-per-phone-per-week limit). { anyDay: true } also runs it outside
 * Thursday/Friday, for testing. null = nothing to do (push off, not the window,
 * everyone already has it, or the week's flyers aren't fully fetched yet).
 */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    return NextResponse.json({ result: await maybeSendWeeklyDigest(new Date(), { anyDay: body.anyDay === true }) });
  } catch (e) {
    return errorResponse(e);
  }
}
