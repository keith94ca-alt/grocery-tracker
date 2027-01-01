import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { type Box, boxPixels } from "@/core/manual-flyer";

/**
 * Item photos cut out of a hand-posted flyer image (stores Flipp doesn't
 * carry). Kept next to the database, so they live in the same volume, and
 * served by /api/flyer-photo/<name>.
 */
export function photoDir(): string {
  const p = (process.env.V2_DATABASE_URL ?? "").replace(/^file:/, "").split("?")[0]!;
  return path.join(path.dirname(path.isAbsolute(p) ? p : path.resolve(process.cwd(), "prisma", p)), "flyer-photos");
}

export const PHOTO_NAME = /^[a-f0-9]{24}\.jpg$/;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_SIDE = 600;

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { Accept: "image/*" } });
  if (!res.ok) throw new Error(`flyer image answered ${res.status}`);
  if (!(res.headers.get("content-type") ?? "").startsWith("image/")) throw new Error("the flyer URL isn't an image");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMAGE_BYTES) throw new Error("the flyer image is too big");
  return buf;
}

/**
 * Cut each box out of the flyer image. Returns the photo URL per box (null
 * where it couldn't be cut). Never throws: photos are extra, prices aren't.
 */
export async function cutFlyerPhotos(flyerUrl: string, boxes: (Box | null)[]): Promise<{ urls: (string | null)[]; error: string | null }> {
  const urls: (string | null)[] = boxes.map(() => null);
  if (!boxes.some(Boolean)) return { urls, error: null };
  try {
    const image = await download(flyerUrl);
    const { width, height } = await sharp(image).metadata();
    if (!width || !height) throw new Error("couldn't read the flyer image");
    await fs.mkdir(photoDir(), { recursive: true });
    for (const [i, box] of boxes.entries()) {
      if (!box) continue;
      const name = `${createHash("sha256").update(`${flyerUrl}|${box.join(",")}`).digest("hex").slice(0, 24)}.jpg`;
      const file = path.join(photoDir(), name);
      const exists = await fs.stat(file).then(() => true, () => false);
      if (!exists) {
        const out = await sharp(image)
          .extract(boxPixels(box, width, height))
          .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 80, mozjpeg: true })
          .toBuffer();
        await fs.writeFile(file, out);
      }
      urls[i] = `/api/flyer-photo/${name}`;
    }
    return { urls, error: null };
  } catch (e) {
    console.warn("[flyers] cutting photos:", String(e));
    return { urls, error: String(e instanceof Error ? e.message : e) };
  }
}
