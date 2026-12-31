import "server-only";
import { cleanName, storeKey } from "@/core/names";
import { db } from "./db";
import { UserError } from "./errors";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
type Client = typeof db | Tx;

export async function findStoreByName(name: string, client: Client = db) {
  const key = storeKey(name);
  const hit = key ? (await client.store.findMany({ select: { id: true, name: true } })).find((s) => storeKey(s.name) === key) : undefined;
  return hit ? client.store.findUnique({ where: { id: hit.id } }) : null;
}

export async function findOrCreateStore(name: string, client: Client = db) {
  const clean = cleanName(name);
  if (!clean) throw new UserError("Store is required");
  return (await findStoreByName(clean, client)) ?? client.store.create({ data: { name: clean } });
}

export async function renameStore(id: number, name: string) {
  const clean = cleanName(name);
  if (!clean) throw new UserError("Name can't be empty");
  const other = await findStoreByName(clean);
  if (other && other.id !== id) throw new UserError(`"${other.name}" already exists. Merge into it instead.`);
  return db.store.update({ where: { id }, data: { name: clean } });
}

export async function mergeStores(fromId: number, intoId: number) {
  if (fromId === intoId) throw new UserError("Pick a different store to merge into");
  await db.$transaction(async (tx) => {
    const into = await tx.store.findUnique({ where: { id: intoId } });
    if (!into) throw new UserError("Store not found");
    await tx.pricePaid.updateMany({ where: { storeId: fromId }, data: { storeId: intoId } });
    for (const p of await tx.packSize.findMany({ where: { storeId: fromId } })) {
      const clash = await tx.packSize.findUnique({ where: { productId_storeId: { productId: p.productId, storeId: intoId } } });
      if (clash) await tx.packSize.delete({ where: { id: p.id } });
      else await tx.packSize.update({ where: { id: p.id }, data: { storeId: intoId } });
    }
    for (const c of await tx.labelCode.findMany({ where: { storeId: fromId } })) {
      const clash = await tx.labelCode.findUnique({ where: { storeId_code: { storeId: intoId, code: c.code } } });
      if (clash) await tx.labelCode.delete({ where: { id: c.id } });
      else await tx.labelCode.update({ where: { id: c.id }, data: { storeId: intoId } });
    }
    await tx.store.delete({ where: { id: fromId } });
  });
}

export async function deleteStore(id: number) {
  const prices = await db.pricePaid.count({ where: { storeId: id } });
  if (prices > 0) throw new UserError("This store has prices. Merge it into another store instead.");
  await db.store.delete({ where: { id } });
}

export async function setStoreLocal(id: number, local: boolean) {
  await db.store.update({ where: { id }, data: { local } });
}

/** Stores, most recently used first. */
export async function storesByRecentUse() {
  const stores = await db.store.findMany({
    include: { prices: { select: { paidOn: true }, orderBy: { paidOn: "desc" }, take: 1 }, _count: { select: { prices: true } } },
  });
  return stores
    .map((s) => ({ id: s.id, name: s.name, local: s.local, lastUsed: s.prices[0]?.paidOn ?? null, prices: s._count.prices }))
    .sort((a, b) => (b.lastUsed ?? "").localeCompare(a.lastUsed ?? "") || a.name.localeCompare(b.name));
}
