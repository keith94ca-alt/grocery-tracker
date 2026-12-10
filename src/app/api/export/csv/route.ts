import { NextResponse } from "next/server";
import { localDate } from "@/core/dates";
import { pricesCsv } from "@/server/backup";

export async function GET() {
  return new NextResponse(await pricesCsv(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="grocery-prices-${localDate()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
