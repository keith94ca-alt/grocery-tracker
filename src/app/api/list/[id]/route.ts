import { NextResponse } from "next/server";
import { UserError } from "@/server/errors";
import { errorResponse, idParam, readJson } from "@/server/http";
import { getListView, removeFromList, setAmount, setChecked } from "@/server/list";

type Ctx = { params: Promise<{ id: string }> };

/** Tick or untick: { checked }. How much to buy: { amount: { quantity, unit } | null } */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const id = idParam((await params).id);
    const body = await readJson(req);
    if (body.checked !== undefined && typeof body.checked !== "boolean") throw new UserError("checked must be true or false");
    if (body.checked === undefined && body.amount === undefined) throw new UserError("Nothing to change");
    if (body.amount !== undefined) await setAmount(id, body.amount);
    if (typeof body.checked === "boolean") await setChecked(id, body.checked);
    return NextResponse.json({ view: await getListView() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    await removeFromList(idParam((await params).id));
    return NextResponse.json({ view: await getListView() });
  } catch (e) {
    return errorResponse(e);
  }
}
