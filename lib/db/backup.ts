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
/** Copies taken just before migrations run; see `preMigrateCopy`. */
export const PRE_MIGRATE_KEPT = 3;
const PRE_MIGRATE_RE = /^pre-migrate-\d+-\d+\.db$/;
/** Half-written files our own writers leave behind if the process dies mid-copy. */
const PARTIAL_RE = /^(roleradar-|resume-|pre-migrate-).*\.partial$/;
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
  await privateDir(dir);
  const day = localDay(now);
  const file = path.join(dir, `roleradar-${day}.db`);
  if (existsSync(file)) return null;

  await snapshotTo(db, file);

  if (resumeFile && existsSync(resumeFile)) {
    const copy = path.join(dir, `resume-${day}.pdf`);
    const partial = `${copy}.partial`;
    await copyFile(resumeFile, partial);
    await chmod(partial, PRIVATE_FILE);
    await rename(partial, copy); // a crash mid-copy can't leave a torn resume under a real name
  }

  const names = await readdir(dir);
  // Only after a good snapshot: leftovers from a crash on an earlier day.
  for (const f of names.filter((n) => PARTIAL_RE.test(n))) await rm(path.join(dir, f), { force: true });
  await rotate(dir, names, SNAPSHOT_RE, keep);
  await rotate(dir, names, RESUME_RE, keep);
  return file;
}

/**
 * Copy the database aside just before pending migrations run, so a migration that succeeds but loses data can be
 * undone from minutes ago rather than from last night's backup. The pid keeps the web app's and the worker's copies
 * apart when both start at once. Returns the copy's path.
 */
export async function preMigrateCopy(db: Db, dir: string, now: number = Date.now()): Promise<string> {
  await privateDir(dir);
  const file = path.join(dir, `pre-migrate-${now}-${process.pid}.db`);
  await snapshotTo(db, file);
  // Names sort by time while the timestamps have the same number of digits, which holds until the year 2286.
  await rotate(dir, await readdir(dir), PRE_MIGRATE_RE, PRE_MIGRATE_KEPT);
  return file;
}

async function privateDir(dir: string) {
  await mkdir(dir, { recursive: true });
  await chmod(dir, PRIVATE_DIR);
}

/** VACUUM INTO a `.partial`, check it, then rename: safe while the app runs, and never a half-written real name. */
async function snapshotTo(db: Db, file: string) {
  const partial = `${file}.partial`;
  await rm(partial, { force: true });
  await db.run(sql`VACUUM INTO ${partial}`);
  await verify(partial);
  await chmod(partial, PRIVATE_FILE);
  await rename(partial, file);
}

/** Names sort by date, so all but the newest `keep` matching `re` are stale. */
async function rotate(dir: string, names: string[], re: RegExp, keep: number) {
  const stale = names.filter((f) => re.test(f)).sort().slice(0, -keep);
  for (const old of stale) await rm(path.join(dir, old), { force: true });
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
