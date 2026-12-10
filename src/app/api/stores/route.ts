import { NextResponse } from "next/server";
import { getStores } from "@/server/queries";

// Kept for the Docker health check, which probes /api/stores.
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getStores());
}
