import { getDb, migrate } from "@/lib/db/client";

/** Fresh, isolated in-memory database per call. */
export async function testDb() {
  const db = getDb(":memory:");
  await migrate(db);
  return db;
}
