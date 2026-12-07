import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate as runMigrations } from "drizzle-orm/libsql/migrator";
import { defaultDbUrl } from "@/lib/paths";
import { preMigrateCopy } from "./backup";
import * as schema from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

/** Wait this long on a locked database instead of failing with SQLITE_BUSY (applies to every pooled connection). */
const BUSY_TIMEOUT_MS = 5000;
/**
 * On globalThis, so one process keeps one client per file even when Next.js dev re-evaluates this module (hot reload)
 * or bundles it more than once. A second client would leak connections and change `data_version` for the first.
 */
const shared = globalThis as typeof globalThis & { __roleradarDbs?: Map<string, Db> };
const cache = (shared.__roleradarDbs ??= new Map<string, Db>());

/** Memoized per URL; ":memory:" always returns a fresh, isolated database. */
export function getDb(url: string = process.env.DATABASE_URL || defaultDbUrl()): Db {
  const memory = url === ":memory:";
  const hit = memory ? undefined : cache.get(url);
  if (hit) return hit;
  if (url.startsWith("file:")) {
    const file = url.slice("file:".length).split("?")[0];
    mkdirSync(path.dirname(path.resolve(file)), { recursive: true, mode: 0o700 });
  }
  const db = drizzle(createClient({ url, timeout: BUSY_TIMEOUT_MS }), { schema });
  if (!memory) cache.set(url, db);
  return db;
}

export type MigrateOptions = {
  /** Before applying pending migrations, copy the database into this folder (see `preMigrateCopy`). */
  safetyCopyDir?: string;
  now?: number;
  /** Tests only: a different migrations folder. */
  migrationsFolder?: string;
};

/**
 * Prepare the connection and apply migrations, first copying the database to `safetyCopyDir` when any are pending.
 * The worker and the web server share one SQLite file, so use WAL (readers don't block the writer); the client's
 * busy timeout makes writers wait on each other instead of failing immediately.
 */
export async function migrate(db: Db, opts: MigrateOptions = {}): Promise<void> {
  const folder = opts.migrationsFolder ?? path.join(process.cwd(), "drizzle");
  const attempt = async () => {
    await db.run(sql`PRAGMA journal_mode = WAL`);
    if (opts.safetyCopyDir && (await hasPendingMigrations(db, folder))) {
      // A failed copy shouldn't keep the app from starting; the nightly backup still exists.
      await preMigrateCopy(db, opts.safetyCopyDir, opts.now).catch((err) =>
        console.error("[db] copy before migrating failed:", err instanceof Error ? err.message : err),
      );
    }
    await runMigrations(db, { migrationsFolder: folder });
  };
  try {
    await attempt();
  } catch (err) {
    // `dev:all` starts the web app and the worker together; if both apply the same migration,
    // the loser fails ("table already exists"). By now the winner has committed, so a retry is a no-op.
    if (!isMigrationRace(err)) throw err;
    await new Promise((r) => setTimeout(r, 250));
    await attempt();
  }
}

/**
 * Whether an existing database has migrations still to apply (drizzle applies every journal entry newer than the
 * last one recorded). A brand-new database has nothing to protect, so it counts as none.
 */
async function hasPendingMigrations(db: Db, folder: string): Promise<boolean> {
  // libsql rows are array-like but not iterable: index them, don't destructure.
  const tables = await db.values(sql`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'`);
  if (tables.length === 0) return false;
  const last = (await db.values<[number | null]>(sql`SELECT max(created_at) FROM __drizzle_migrations`))[0]?.[0];
  if (last == null) return false;
  const journal = JSON.parse(readFileSync(path.join(folder, "meta", "_journal.json"), "utf8")) as { entries: { when: number }[] };
  return journal.entries.some((e) => e.when > Number(last));
}

/** The error another process causes by migrating at the same moment, as opposed to a broken migration. */
export function isMigrationRace(err: unknown): boolean {
  const text = (e: unknown): string => (e instanceof Error ? `${e.message} ${text(e.cause)}` : "");
  return /already exists|SQLITE_BUSY|database is locked/i.test(text(err));
}

/**
 * Nightly upkeep: fold the write-ahead log back into the database file and refresh query-planner stats.
 * `checkpointBusy`: a reader kept the checkpoint from finishing (SQLite reports that instead of failing), so the
 * log wasn't emptied this time.
 */
export async function maintainDb(db: Db): Promise<{ checkpointBusy: boolean }> {
  const [row] = await db.values<[number, number, number]>(sql`PRAGMA wal_checkpoint(TRUNCATE)`);
  await db.run(sql`PRAGMA optimize`);
  return { checkpointBusy: Number(row?.[0]) === 1 };
}

/** SQLite's quick integrity check of the live database: "ok", or what it found wrong. */
export async function checkIntegrity(db: Db): Promise<string> {
  const rows = await db.values<[string]>(sql`PRAGMA quick_check`);
  return rows.map((r) => String(r[0])).join("; ");
}
