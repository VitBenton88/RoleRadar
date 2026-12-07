import { existsSync } from "node:fs";
import { chmod, copyFile, mkdir, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import type { Db } from "./client";

/** Daily snapshots to keep; older ones are deleted. */
export const BACKUPS_KEPT = 7;
const SNAPSHOT_RE = /^roleradar-\d{4}-\d{2}-\d{2}\.db$/;
const RESUME_RE = /^resume-\d{4}-\d{2}-\d{2}\.pdf$/;
/** Backups hold your resume and profile, and Documents may sync to iCloud: owner-only. */
const PRIVATE_DIR = 0o700;
const PRIVATE_FILE = 0o600;

const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export type BackupOptions = { dir: string; resumeFile?: string; now?: number; keep?: number };

/**
 * Write today's snapshot (`roleradar-YYYY-MM-DD.db`) with VACUUM INTO, which is safe while the app
 * is running, check it, copy the resume next to it (`resume-YYYY-MM-DD.pdf`, so a bad upload can't
 * replace every good copy) and drop old ones. Returns null when today's snapshot already exists.
 */
export async function backupDb(db: Db, { dir, resumeFile, now = Date.now(), keep = BACKUPS_KEPT }: BackupOptions) {
  await mkdir(dir, { recursive: true });
  await chmod(dir, PRIVATE_DIR);
  const day = localDay(now);
  const file = path.join(dir, `roleradar-${day}.db`);
  if (existsSync(file)) return null;

  const partial = `${file}.partial`;
  await rm(partial, { force: true });
  await db.run(sql`VACUUM INTO ${partial}`);
  await verify(partial);
  await chmod(partial, PRIVATE_FILE);
  await rename(partial, file); // a half-written snapshot never looks like a real one

  if (resumeFile && existsSync(resumeFile)) {
    const copy = path.join(dir, `resume-${day}.pdf`);
    await copyFile(resumeFile, copy);
    await chmod(copy, PRIVATE_FILE);
  }

  const names = await readdir(dir);
  for (const re of [SNAPSHOT_RE, RESUME_RE]) {
    // Names sort by date, so all but the newest `keep` are stale.
    const stale = names.filter((f) => re.test(f)).sort().slice(0, -keep);
    for (const old of stale) await rm(path.join(dir, old));
  }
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
