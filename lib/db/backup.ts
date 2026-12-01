import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import type { Db } from "./client";

/** Daily snapshots to keep; older ones are deleted. */
export const BACKUPS_KEPT = 7;
const SNAPSHOT_RE = /^roleradar-\d{4}-\d{2}-\d{2}\.db$/;

const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export type BackupOptions = { dir: string; resumeFile?: string; now?: number; keep?: number };

/**
 * Write today's snapshot (`roleradar-YYYY-MM-DD.db`) with VACUUM INTO, which is safe while the app
 * is running, check it, copy the resume next to it and drop old snapshots. Returns null when today's
 * snapshot already exists.
 */
export async function backupDb(db: Db, { dir, resumeFile, now = Date.now(), keep = BACKUPS_KEPT }: BackupOptions) {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `roleradar-${localDay(now)}.db`);
  if (existsSync(file)) return null;

  const partial = `${file}.partial`;
  await rm(partial, { force: true });
  await db.run(sql`VACUUM INTO ${partial}`);
  await verify(partial);
  await rename(partial, file); // a half-written snapshot never looks like a real one

  if (resumeFile && existsSync(resumeFile)) await copyFile(resumeFile, path.join(dir, "resume.pdf"));

  const snapshots = (await readdir(dir)).filter((f) => SNAPSHOT_RE.test(f)).sort();
  for (const old of snapshots.slice(0, -keep)) await rm(path.join(dir, old));
  return file;
}

async function verify(file: string) {
  const client = createClient({ url: `file:${file}` });
  try {
    const res = await client.execute("PRAGMA quick_check");
    const result = String(res.rows[0]?.[0]);
    if (result !== "ok") throw new Error(`backup failed its integrity check: ${result}`);
  } catch (err) {
    await rm(file, { force: true });
    throw err;
  } finally {
    client.close();
  }
}
