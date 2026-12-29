import { NextResponse } from "next/server";
import { UserError } from "@/server/errors";
import { errorResponse, readJson } from "@/server/http";
import { readTag } from "@/server/tag-reader";

export const dynamic = "force-dynamic";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
/** The phone shrinks photos to well under this first; Claude takes up to 5 MB. */
const MAX_BASE64 = 6_000_000;

/** Read a price label: { image: base64, mediaType }. Fills in the form, never saves. */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const data = typeof body.image === "string" ? body.image : "";
    const mediaType = typeof body.mediaType === "string" ? body.mediaType : "";
    if (!TYPES.includes(mediaType) || !data || !/^[A-Za-z0-9+/]+=*$/.test(data.slice(-200))) throw new UserError("That isn't a photo");
    if (data.length > MAX_BASE64) throw new UserError("That photo is too big");
    return NextResponse.json(await readTag({ data, mediaType }));
  } catch (e) {
    return errorResponse(e);
  }
}
