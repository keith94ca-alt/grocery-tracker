import { NextResponse } from "next/server";
import type { TagResult } from "@/core/tag";
import { labelToResult } from "@/core/tag";
import { UserError } from "@/server/errors";
import { errorResponse, readJson } from "@/server/http";
import { knownLabelCode } from "@/server/label-codes";
import { readLabelPhoto } from "@/server/label-reader";
import { readTag, tagReaderEnabled } from "@/server/tag-reader";

export const dynamic = "force-dynamic";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
/** The phone shrinks photos to well under this first. */
const MAX_BASE64 = 8_000_000;

/**
 * Read a price label: { image: base64, mediaType, storeName?, barcode?, orientation? }. Fills in the
 * form, never saves. Barcode + OCR here first; Claude only if a key is set and
 * that didn't read everything.
 */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const data = typeof body.image === "string" ? body.image : "";
    const mediaType = typeof body.mediaType === "string" ? body.mediaType : "";
    const storeName = typeof body.storeName === "string" ? body.storeName.slice(0, 100) : "";
    if (!TYPES.includes(mediaType) || !data || !/^[A-Za-z0-9+/]+=*$/.test(data.slice(-200))) throw new UserError("That isn't a photo");
    if (data.length > MAX_BASE64) throw new UserError("That photo is too big");

    // From the live scanner: the barcode it read and which way round it was.
    const scanned =
      typeof body.barcode === "string" && /^\d{8,14}$/.test(body.barcode)
        ? { text: body.barcode, orientation: [0, 90, 180, 270].includes(Number(body.orientation)) ? Number(body.orientation) : 0 }
        : null;
    const { outcome, code } = await readLabelPhoto(Buffer.from(data, "base64"), scanned);
    let result: TagResult = labelToResult(outcome);
    if (outcome.kind !== "read" && tagReaderEnabled()) {
      const ai = await readTag({ data, mediaType }).catch(() => null);
      // With a barcode total, Claude has to agree with it.
      const agrees = ai?.ok && (outcome.kind !== "total-only" || ai.form.price === (outcome.totalCents / 100).toFixed(2));
      if (ai && agrees) result = ai;
    }
    if (!result.ok) return NextResponse.json(result);
    return NextResponse.json({ ...result, code, known: code ? await knownLabelCode(code, storeName) : null });
  } catch (e) {
    return errorResponse(e);
  }
}
