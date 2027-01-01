import fs from "node:fs/promises";
import path from "node:path";
import { PHOTO_NAME, photoDir } from "@/server/flyer-photos";

export const dynamic = "force-dynamic";

/** An item photo cut from a hand-posted flyer. Names are content hashes, so they never change. */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!PHOTO_NAME.test(name)) return new Response("Not found", { status: 404 });
  const data = await fs.readFile(path.join(photoDir(), name)).catch(() => null);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
