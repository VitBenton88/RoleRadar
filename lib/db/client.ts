import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate as runMigrations } from "drizzle-orm/libsql/migrator";
import { defaultDbUrl } from "@/lib/paths";
import * as schema from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

/** Wait this long on a locked database instead of failing with SQLITE_BUSY (applies to every pooled connection). */
export const BUSY_TIMEOUT_MS = 5000;
const cache = new Map<string, Db>();

/** Memoized per URL; ":memory:" always returns a fresh, isolated database. */
export function getDb(url: string = process.env.DATABASE_URL || defaultDbUrl()): Db {
  const memory = url === ":memory:";
  const hit = memory ? undefined : cache.get(url);
  if (hit) return hit;
  if (url.startsWith("file:")) {
    const file = url.slice("file:".length).split("?")[0];
    mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  const db = drizzle(createClient({ url, timeout: BUSY_TIMEOUT_MS }), { schema });
  if (!memory) cache.set(url, db);
  return db;
}

/**
 * Prepare the connection and apply migrations. The worker and the web server share one
 * SQLite file, so use WAL (readers don't block the writer); the client's busy timeout
 * makes writers wait on each other instead of failing immediately.
 */
export async function migrate(db: Db): Promise<void> {
  await db.run(sql`PRAGMA journal_mode = WAL`);
  const folder = path.join(process.cwd(), "drizzle");
  try {
    await runMigrations(db, { migrationsFolder: folder });
  } catch (err) {
    // `dev:all` starts the web app and the worker together; if both apply the same migration,
    // the loser fails ("table already exists"). By now the winner has committed, so a retry is a no-op.
    if (!isMigrationRace(err)) throw err;
    await new Promise((r) => setTimeout(r, 250));
    await runMigrations(db, { migrationsFolder: folder });
  }
}

/** The error another process causes by migrating at the same moment, as opposed to a broken migration. */
export function isMigrationRace(err: unknown): boolean {
  const text = (e: unknown): string => (e instanceof Error ? `${e.message} ${text(e.cause)}` : "");
  return /already exists|SQLITE_BUSY|database is locked/i.test(text(err));
}

/** Nightly upkeep: fold the write-ahead log back into the database file and refresh query-planner stats. */
export async function maintainDb(db: Db): Promise<void> {
  await db.run(sql`PRAGMA wal_checkpoint(TRUNCATE)`);
  await db.run(sql`PRAGMA optimize`);
}
