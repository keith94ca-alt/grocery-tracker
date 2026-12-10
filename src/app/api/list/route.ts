import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/server/http";
import { addToList, clearDone, getListView } from "@/server/list";

export async function GET() {
  try {
    return NextResponse.json(await getListView(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Add an item: { name } */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const r = await addToList(typeof body.name === "string" ? body.name : "");
    return NextResponse.json({ view: await getListView(), alreadyThere: r.alreadyThere });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Clear everything that's ticked off. */
export async function DELETE() {
  try {
    const cleared = await clearDone();
    return NextResponse.json({ view: await getListView(), cleared });
  } catch (e) {
    return errorResponse(e);
  }
}
