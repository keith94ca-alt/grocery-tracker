import { NextResponse } from "next/server";
import { parseBackup } from "@/core/backup";
import { restoreBackup } from "@/server/backup";
import { UserError } from "@/server/errors";
import { errorResponse, readJson } from "@/server/http";

/** Replace all household data with a backup made by GET /api/export/json. */
export async function POST(req: Request) {
  try {
    const parsed = parseBackup(await readJson(req));
    if (!parsed.ok) throw new UserError(parsed.error);
    return NextResponse.json(await restoreBackup(parsed.backup));
  } catch (e) {
    return errorResponse(e);
  }
}
