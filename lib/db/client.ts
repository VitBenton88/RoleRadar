import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate as runMigrations } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

const DEFAULT_URL = "file:data/roleradar.db";
const cache = new Map<string, Db>();

/** Memoized per URL; ":memory:" always returns a fresh, isolated database. */
export function getDb(url: string = process.env.DATABASE_URL ?? DEFAULT_URL): Db {
  const memory = url === ":memory:";
  const hit = memory ? undefined : cache.get(url);
  if (hit) return hit;
  if (url.startsWith("file:")) {
    const file = url.slice("file:".length).split("?")[0];
    mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  const db = drizzle(createClient({ url }), { schema });
  if (!memory) cache.set(url, db);
  return db;
}

export async function migrate(db: Db): Promise<void> {
  await runMigrations(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
}
