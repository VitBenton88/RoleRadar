import "server-only";
import { connection } from "next/server";
import { backupDir } from "@/lib/paths";
import { getDb, migrate, type Db } from "./client";

/** On globalThis so Next.js dev hot reload doesn't migrate again or lose track of the client (see getDb). */
const shared = globalThis as typeof globalThis & { __roleradarAppDb?: Promise<Db> };

/** The app's database, migrated once per server process. Call only from request-time code. */
export async function appDb(): Promise<Db> {
  await connection(); // always read the database at request time, never at build
  shared.__roleradarAppDb ??= (async () => {
    const db = getDb();
    await migrate(db, { safetyCopyDir: backupDir() });
    return db;
  })().catch((err) => {
    shared.__roleradarAppDb = undefined; // let the next request try again instead of failing forever
    throw err;
  });
  return shared.__roleradarAppDb;
}

/** Current time for request-time rendering; awaits connection() so it never runs at build. */
export async function requestNow(): Promise<number> {
  await connection();
  return Date.now();
}
