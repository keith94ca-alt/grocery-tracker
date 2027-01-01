/**
 * The barcode reader's WebAssembly file, served by this app (never a CDN) so
 * scanning works on store Wi-Fi that blocks things, and offline once cached.
 * The version is in the name so a new one is never mixed with an old cache.
 */
export const ZXING_VERSION = "2.2.4";
export const ZXING_WASM_PATH = `/zxing/reader-${ZXING_VERSION}.wasm`;

/** What the camera reads: shop barcodes only. */
export const BARCODE_FORMATS = ["UPC-A", "EAN-13", "UPC-E", "EAN-8"] as const;
