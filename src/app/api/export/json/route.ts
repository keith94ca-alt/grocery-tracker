import { NextResponse } from "next/server";
import { localDate } from "@/core/dates";
import { exportBackup } from "@/server/backup-export";

export async function GET() {
  const backup = await exportBackup();
  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="grocery-backup-${localDate()}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
