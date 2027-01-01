import { readFile } from "node:fs/promises";
import path from "node:path";
import { ZXING_WASM_PATH } from "@/core/zxing";

export const dynamic = "force-static";

/** The barcode reader's wasm, from node_modules. Only the one current file name is served. */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (`/zxing/${file}` !== ZXING_WASM_PATH) return new Response("Not found", { status: 404 });
  const wasm = await readFile(path.join(process.cwd(), "node_modules/zxing-wasm/dist/reader/zxing_reader.wasm"));
  return new Response(new Uint8Array(wasm), {
    headers: { "Content-Type": "application/wasm", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}

export function generateStaticParams() {
  return [{ file: ZXING_WASM_PATH.split("/").pop()! }];
}
