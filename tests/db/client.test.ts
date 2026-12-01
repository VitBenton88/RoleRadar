import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { migrate } from "@/lib/db/client";
import { eq } from "drizzle-orm";
import { jobs } from "@/lib/db/schema";
import { testDb } from "../helpers/db";

describe("db client", () => {
  it("migrates and round-trips a job", async () => {
    const db = await testDb();
    await db.insert(jobs).values({
      dedupeHash: "h1",
      company: "Acme",
      title: "Frontend Engineer",
      locationText: "Remote - US",
      locClass: "remote_us",
      remote: true,
      description: "",
      applyUrl: "https://example.com/1",
      ats: "greenhouse",
      firstSeenAt: 1,
      sources: ["greenhouse"],
    });
    const [row] = await db.select().from(jobs).where(eq(jobs.dedupeHash, "h1"));
    expect(row.title).toBe("Frontend Engineer");
    expect(row.status).toBe("new");
    expect(row.sources).toEqual(["greenhouse"]);
  });
});

describe("file databases", () => {
  it("use WAL and a busy timeout so the worker and web server can share the file", async () => {
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const { sql } = await import("drizzle-orm");
    const { getDb, migrate } = await import("@/lib/db/client");
    const file = path.join(mkdtempSync(path.join(tmpdir(), "rr-")), "t.db");
    const db = getDb(`file:${file}`);
    await migrate(db);
    const mode = await db.get<{ journal_mode: string }>(sql`PRAGMA journal_mode`);
    const busy = await db.transaction((tx) => tx.get<{ timeout: number }>(sql`PRAGMA busy_timeout`));
    expect(mode.journal_mode).toBe("wal");
    expect(Object.values(busy)[0]).toBe(5000);
  });
});

describe("migrate", () => {
  it("succeeds when the web app and the worker migrate the same new file at once", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "roleradar-")), "race.db");
    const open = () => drizzle(createClient({ url: `file:${file}`, timeout: 5000 }), { schema });
    const results = await Promise.allSettled([migrate(open()), migrate(open())]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
  });
});
