import { NextResponse } from "next/server";
import { errorResponse, idParam, readJson } from "@/server/http";
import { addToList, clearDone, getListView } from "@/server/list";

export async function GET() {
  try {
    return NextResponse.json(await getListView(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Add an item: { name, amount?: { quantity, unit } } */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const r = await addToList(typeof body.name === "string" ? body.name : "", body.amount);
    return NextResponse.json({ view: await getListView(), id: r.item.id, alreadyThere: r.alreadyThere });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Clear ticked rows: ?ids=1,2 for exactly those, or every ticked one. */
export async function DELETE(req: Request) {
  try {
    const raw = new URL(req.url).searchParams.get("ids");
    const cleared = await clearDone(raw === null ? null : raw.split(",").filter(Boolean).map(idParam));
    return NextResponse.json({ view: await getListView(), cleared });
  } catch (e) {
    return errorResponse(e);
  }
}
