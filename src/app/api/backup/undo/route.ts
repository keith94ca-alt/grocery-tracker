import { NextResponse } from "next/server";
import { latestAutoBackup } from "@/server/auto-backup";
import { restoreBackup } from "@/server/backup";
import { UserError } from "@/server/errors";
import { errorResponse, readJson } from "@/server/http";

/** Put back what was there before the last restore or import. That is saved first too, so this can be undone as well. */
export async function POST(req: Request) {
  try {
    await readJson(req); // JSON only: stops cross-site form posts
    const last = await latestAutoBackup();
    if (!last) throw new UserError("There's nothing to put back.");
    return NextResponse.json(await restoreBackup(last.backup));
  } catch (e) {
    return errorResponse(e);
  }
}
