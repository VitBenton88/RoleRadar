import "server-only";
import { connection } from "next/server";
import { getDb, migrate, type Db } from "./client";

let ready: Promise<Db> | undefined;

/** The app's database, migrated once per server process. Call only from request-time code. */
export async function appDb(): Promise<Db> {
  await connection(); // always read the database at request time, never at build
  ready ??= (async () => {
    const db = getDb();
    await migrate(db);
    return db;
  })().catch((err) => {
    ready = undefined; // let the next request try again instead of failing forever
    throw err;
  });
  return ready;
}

/** Current time for request-time rendering; awaits connection() so it never runs at build. */
export async function requestNow(): Promise<number> {
  await connection();
  return Date.now();
}
