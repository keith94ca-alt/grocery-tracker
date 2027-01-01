import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp, { type Sharp } from "sharp";
import { createWorker, PSM, type Worker } from "tesseract.js";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { localDate } from "@/core/dates";
import { type LabelOutcome, type PriceBarcode, parsePriceBarcode, readLabel } from "@/core/label-read";
import { UserError } from "./errors";

/**
 * Reads a weighed-pack label photo on this server, with no AI and nothing sent
 * anywhere: the barcode (zxing) for the exact total, then the text (Tesseract)
 * for the price per kg or the weight.
 */
const NM = path.join(process.cwd(), "node_modules");
const g = globalThis as unknown as { __ocr?: Promise<Worker>; __zxing?: boolean; __labelReads?: { day: string; count: number } };

/** CPU, not money, but the site has no login yet. */
const DAILY_LIMIT = () => Number(process.env.LABEL_DAILY_LIMIT) || 300;

function ocrWorker(): Promise<Worker> {
  g.__ocr ??= createWorker("eng", 1, {
    // bundled with the app: no download at run time
    langPath: path.join(NM, "@tesseract.js-data/eng/4.0.0_best_int"),
    gzip: true,
    cacheMethod: "none",
  }).then(async (w) => {
    await w.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: "300" });
    return w;
  });
  g.__ocr.catch(() => (g.__ocr = undefined));
  return g.__ocr;
}

function zxingReady() {
  if (g.__zxing) return;
  // the wasm from node_modules, not the CDN
  prepareZXingModule({ overrides: { wasmBinary: readFileSync(path.join(NM, "zxing-wasm/dist/reader/zxing_reader.wasm")).buffer as ArrayBuffer } });
  g.__zxing = true;
}

async function findBarcode(upright: Buffer): Promise<{ code: PriceBarcode; orientation: number } | null> {
  zxingReady();
  const variants = [
    (s: Sharp) => s.resize(1600, 1600, { fit: "inside" }),
    (s: Sharp) => s,
    (s: Sharp) => s.greyscale().normalise().sharpen({ sigma: 2 }),
  ];
  for (const v of variants) {
    const png = await v(sharp(upright)).png().toBuffer();
    const found = await readBarcodes(new Blob([new Uint8Array(png)]), { formats: ["UPC-A", "EAN-13"], tryHarder: true, tryRotate: true });
    for (const r of found) {
      const code = parsePriceBarcode(r.text);
      if (code) return { code, orientation: ((Math.round(r.orientation / 90) * 90) % 360 + 360) % 360 };
    }
  }
  return null;
}

async function ocr(upright: Buffer, rotation: number): Promise<string> {
  const w = await ocrWorker();
  const img = sharp(rotation ? await sharp(upright).rotate(rotation).toBuffer() : upright).greyscale().resize(2400, 2400, { fit: "inside", withoutEnlargement: true }).normalise();
  let text = "";
  for (const pass of [img.clone(), img.clone().sharpen().threshold(150)]) text += "\n" + (await w.recognize(await pass.png().toBuffer())).data.text;
  return text;
}

export interface PhotoRead {
  outcome: LabelOutcome;
  /** the store's item number from the barcode */
  code: string | null;
}

/**
 * `scanned`: a barcode the phone's live scanner already read from this frame. It's
 * checked again here (both check digits) and saves looking for it.
 */
export async function readLabelPhoto(photo: Buffer, scanned?: { text: string; orientation: number } | null): Promise<PhotoRead> {
  const day = localDate();
  if (g.__labelReads?.day !== day) g.__labelReads = { day, count: 0 };
  if (g.__labelReads.count >= DAILY_LIMIT()) throw new UserError("That's enough label photos for today. Type the price in instead.");
  g.__labelReads.count++;

  const started = Date.now();
  let upright: Buffer;
  try {
    upright = await sharp(photo).rotate().jpeg({ quality: 92 }).toBuffer(); // the phone's EXIF orientation
  } catch {
    throw new UserError("That isn't a photo");
  }
  const fromScan = scanned ? parsePriceBarcode(scanned.text) : null;
  const barcode = fromScan
    ? { code: fromScan, orientation: scanned!.orientation }
    : await findBarcode(upright).catch((e) => {
        console.warn("[label] barcode", String(e));
        return null;
      });
  // The barcode says which way up the label is; without one, try both ways.
  const first = barcode?.orientation ?? 0;
  const texts: string[] = [];
  let outcome: LabelOutcome = { kind: "none", why: "nothing read" };
  for (const rotation of [first, (first + 180) % 360]) {
    texts.push(await ocr(upright, rotation));
    outcome = readLabel(barcode?.code ?? null, texts);
    if (outcome.kind === "read") break;
  }
  console.log(`[label] ${barcode ? `barcode ${barcode.code.item}${fromScan ? " (live scan)" : ""}` : "no barcode"} -> ${outcome.kind}${outcome.kind === "read" ? ` (${outcome.read.how})` : ""} in ${Date.now() - started} ms`);
  return { outcome, code: barcode?.code.item ?? null };
}
