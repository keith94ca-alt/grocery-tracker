import "server-only";
import { guessCategory, isCategory, kindForCategory } from "@/core/categories";
import { cleanName, findByName } from "@/core/names";
import type { Kind } from "@/core/units";
import { db } from "./db";
import { UserError } from "./errors";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
type Client = typeof db | Tx;

const KINDS: Kind[] = ["mass", "volume", "count"];

export async function findProductByName(name: string, client: Client = db, { loose = false } = {}) {
  const hit = findByName(await client.product.findMany({ select: { id: true, name: true } }), name, { loose });
  return hit ? client.product.findUnique({ where: { id: hit.id } }) : null;
}

export const MAX_NAME = 100;

/** Find by name (any case, accents, singular or plural), or create with a guessed category. */
export async function findOrCreateProduct(name: string, client: Client = db, kind?: Kind) {
  const clean = cleanName(name);
  if (!clean) throw new UserError("Item name is required");
  if (clean.length > MAX_NAME) throw new UserError("That name is too long");
  const existing = await findProductByName(clean, client, { loose: true });
  if (existing) return existing;
  const category = guessCategory(clean);
  return client.product.create({ data: { name: clean, category, kind: kind ?? kindForCategory(category) } });
}

export async function updateProduct(id: number, fields: { name?: string; category?: string; kind?: string }) {
  const data: { name?: string; category?: string; kind?: string } = {};
  if (fields.name !== undefined) {
    const clean = cleanName(fields.name);
    if (!clean) throw new UserError("Name can't be empty");
    if (clean.length > MAX_NAME) throw new UserError("That name is too long");
    const other = await findProductByName(clean);
    if (other && other.id !== id) throw new UserError(`"${other.name}" already exists. Merge into it instead.`);
    data.name = clean;
  }
  if (fields.category !== undefined) {
    if (!isCategory(fields.category)) throw new UserError("Unknown category");
    data.category = fields.category;
  }
  if (fields.kind !== undefined) {
    if (!KINDS.includes(fields.kind as Kind)) throw new UserError("Unknown comparison unit");
    data.kind = fields.kind;
  }
  const product = await db.product.update({ where: { id }, data });
  if (data.name) await db.listItem.updateMany({ where: { productId: id }, data: { name: data.name } });
  return product;
}

/** Move everything from one product into another, then delete the first. */
export async function mergeProducts(fromId: number, intoId: number) {
  if (fromId === intoId) throw new UserError("Pick a different item to merge into");
  await db.$transaction(async (tx) => {
    const [from, into] = await Promise.all([
      tx.product.findUnique({ where: { id: fromId } }),
      tx.product.findUnique({ where: { id: intoId } }),
    ]);
    if (!from || !into) throw new UserError("Item not found");
    await tx.pricePaid.updateMany({ where: { productId: fromId }, data: { productId: intoId } });
    await tx.listItem.updateMany({ where: { productId: fromId }, data: { productId: intoId, name: into.name } });
    for (const p of await tx.packSize.findMany({ where: { productId: fromId } })) {
      const clash = await tx.packSize.findUnique({ where: { productId_storeId: { productId: intoId, storeId: p.storeId } } });
      if (clash) await tx.packSize.delete({ where: { id: p.id } });
      else await tx.packSize.update({ where: { id: p.id }, data: { productId: intoId } });
    }
    for (const r of await tx.matchRule.findMany({ where: { productId: fromId } })) {
      const clash = await tx.matchRule.findUnique({ where: { productId_flyerKey: { productId: intoId, flyerKey: r.flyerKey } } });
      if (clash) await tx.matchRule.delete({ where: { id: r.id } });
      else await tx.matchRule.update({ where: { id: r.id }, data: { productId: intoId } });
    }
    for (const c of await tx.labelCode.findMany({ where: { productId: fromId } })) await tx.labelCode.update({ where: { id: c.id }, data: { productId: intoId } });
    await tx.productCode.updateMany({ where: { productId: fromId }, data: { productId: intoId } });
    // Drop duplicate open list rows created by the merge.
    const open = await tx.listItem.findMany({ where: { productId: intoId, checked: false }, orderBy: { createdAt: "asc" } });
    if (open.length > 1) await tx.listItem.deleteMany({ where: { id: { in: open.slice(1).map((l) => l.id) } } });
    await tx.product.delete({ where: { id: fromId } });
  });
}

export async function deleteProduct(id: number) {
  await db.$transaction([
    db.listItem.deleteMany({ where: { productId: id } }),
    // the database also cascades these; said out loud so a lost foreign-key setting can't leave orphans
    db.productCode.deleteMany({ where: { productId: id } }),
    db.labelCode.deleteMany({ where: { productId: id } }),
    db.product.delete({ where: { id } }),
  ]);
}

export async function allProductNames() {
  return db.product.findMany({ select: { id: true, name: true, category: true }, orderBy: { name: "asc" } });
}
