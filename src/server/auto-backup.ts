import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { type Backup, parseBackup } from "@/core/backup";
import { exportBackup } from "./backup-export";
import { UserError } from "./errors";

/** Kept next to the database, so they live in the same volume. */
function dir(): string {
  const p = (process.env.V2_DATABASE_URL ?? "").replace(/^file:/, "").split("?")[0]!;
  return path.join(path.dirname(path.isAbsolute(p) ? p : path.resolve(process.cwd(), "prisma", p)), "backups");
}
const KEEP = 10;
const FILE = /^before-replace-(\d+)\.json$/;

async function files(): Promise<string[]> {
  const all = await fs.readdir(dir()).catch(() => [] as string[]);
  return all.filter((f) => FILE.test(f)).sort((a, b) => Number(b.match(FILE)![1]) - Number(a.match(FILE)![1]));
}

/** Copy everything to a file before a restore or import replaces it. Throws if it can't: no copy, no replacing. */
export async function saveAutoBackup(): Promise<void> {
  try {
    const backup = await exportBackup();
    if (backup.products.length + backup.stores.length === 0) return;
    await fs.mkdir(dir(), { recursive: true });
    await fs.writeFile(path.join(dir(), `before-replace-${Date.now()}.json`), JSON.stringify(backup));
    for (const old of (await files()).slice(KEEP)) await fs.rm(path.join(dir(), old), { force: true });
  } catch (e) {
    console.error("[backup]", e);
    throw new UserError("Couldn't save a safety copy first, so nothing was replaced.");
  }
}

export async function latestAutoBackup(): Promise<{ savedAt: Date; backup: Backup } | null> {
  for (const f of await files()) {
    try {
      const parsed = parseBackup(JSON.parse(await fs.readFile(path.join(dir(), f), "utf8")));
      if (parsed.ok) return { savedAt: new Date(Number(f.match(FILE)![1])), backup: parsed.backup };
    } catch (e) {
      console.warn("[backup] skipping", f, String(e));
    }
  }
  return null;
}
