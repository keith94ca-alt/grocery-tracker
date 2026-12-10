import "server-only";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import type { V1Data } from "@/core/import-v1";

export class V1SourceError extends Error {}

/** The v1 database location. v2 only ever reads it. */
export function v1DatabaseUrl(): string {
  return process.env.V1_DATABASE_URL ?? process.env.DATABASE_URL ?? "file:/data/prices.db";
}

function fileFromUrl(url: string): string {
  const p = url.replace(/^file:/, "").split("?")[0]!;
  // Prisma resolves relative SQLite paths against the schema directory.
  return path.isAbsolute(p) ? p : path.resolve(process.cwd(), "prisma", p);
}

type Row = Record<string, unknown>;

/** Read everything the importer needs from the v1 SQLite file (SELECTs only). */
export async function readV1(): Promise<V1Data & { source: string }> {
  const url = v1DatabaseUrl();
  const file = fileFromUrl(url);
  const v2File = fileFromUrl(process.env.V2_DATABASE_URL ?? "");
  if (file === v2File) throw new V1SourceError("The v1 and v2 databases point at the same file; refusing to read.");
  // Check first: opening a missing SQLite path would create an empty file.
  if (!fs.existsSync(file)) throw new V1SourceError(`No v1 database found at ${file}.`);

  const client = new PrismaClient({ datasourceUrl: url });
  try {
    const tables = new Set(
      (await client.$queryRawUnsafe<Row[]>(`SELECT name FROM sqlite_master WHERE type = 'table'`)).map((r) =>
        String(r.name),
      ),
    );
    if (!tables.has("Item") || !tables.has("PriceEntry")) {
      throw new V1SourceError("That file doesn't look like a v1 database (no Item/PriceEntry tables).");
    }
    const columns = async (table: string) =>
      new Set((await client.$queryRawUnsafe<Row[]>(`PRAGMA table_info("${table}")`)).map((r) => String(r.name)));
    const pick = (cols: Set<string>, name: string) => (cols.has(name) ? `"${name}"` : `NULL AS "${name}"`);

    const itemCols = await columns("Item");
    const entryCols = await columns("PriceEntry");
    const items = await client.$queryRawUnsafe<Row[]>(
      `SELECT "id", "name", ${pick(itemCols, "category")}, ${pick(itemCols, "unit")}, ${pick(itemCols, "targetPrice")} FROM "Item"`,
    );
    const entries = await client.$queryRawUnsafe<Row[]>(
      `SELECT "id", "itemId", "price", ${pick(entryCols, "quantity")}, ${pick(entryCols, "unit")}, "store",
              ${pick(entryCols, "source")}, ${pick(entryCols, "priceType")}, "date", ${pick(entryCols, "notes")}
       FROM "PriceEntry"`,
    );
    const list = tables.has("ShoppingListItem")
      ? await client.$queryRawUnsafe<Row[]>(`SELECT "id", "name", "checked", "itemId", "sortOrder" FROM "ShoppingListItem"`)
      : [];
    const stores = tables.has("Store") ? await client.$queryRawUnsafe<Row[]>(`SELECT "id", "name" FROM "Store"`) : [];

    const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
    return {
      source: file,
      items: items.map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        category: str(r.category),
        unit: str(r.unit),
        targetPrice: num(r.targetPrice),
      })),
      entries: entries.map((r) => ({
        id: Number(r.id),
        itemId: Number(r.itemId),
        price: Number(r.price),
        quantity: num(r.quantity),
        unit: str(r.unit),
        store: String(r.store ?? ""),
        source: str(r.source),
        priceType: str(r.priceType),
        date: r.date instanceof Date ? r.date : typeof r.date === "number" || typeof r.date === "bigint" ? Number(r.date) : String(r.date),
        notes: str(r.notes),
      })),
      list: list.map((r) => ({
        id: Number(r.id),
        name: String(r.name ?? ""),
        checked: r.checked === true || Number(r.checked) === 1,
        itemId: num(r.itemId),
        sortOrder: num(r.sortOrder),
      })),
      stores: stores.map((r) => ({ id: Number(r.id), name: String(r.name ?? "") })),
    };
  } finally {
    await client.$disconnect();
  }
}
