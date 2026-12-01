import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { isMigrationRace, maintainDb, migrate } from "@/lib/db/client";
import { upsertJobs } from "@/lib/repo/jobs";
import { sql } from "drizzle-orm";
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

describe("isMigrationRace", () => {
  it("retries only when another process got there first or held the lock", () => {
    const wrapped = (msg: string) => Object.assign(new Error("Failed to run the query"), { cause: new Error(msg) });
    expect(isMigrationRace(wrapped("SqliteError: table `companies` already exists"))).toBe(true);
    expect(isMigrationRace(new Error("SQLITE_BUSY: database is locked"))).toBe(true);
    expect(isMigrationRace(wrapped('near "CREAT": syntax error'))).toBe(false);
    expect(isMigrationRace(new Error("no such file or directory"))).toBe(false);
  });
});

describe("maintainDb", () => {
  it("empties the write-ahead log", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "roleradar-")), "wal.db");
    const db = drizzle(createClient({ url: `file:${file}` }), { schema });
    await migrate(db);
    await upsertJobs(db, [
      {
        source: "t",
        company: "Acme",
        title: "Frontend Engineer",
        locationText: "Remote - US",
        remote: true,
        description: "x".repeat(50_000),
        applyUrl: "https://x",
        ats: "other",
        postedAt: null,
        locClass: "remote_us",
      },
    ]);
    expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
    await maintainDb(db);
    expect(statSync(`${file}-wal`).size).toBe(0);
  });
});

describe("indexes", () => {
  it("closing missing jobs looks up a company's jobs by index instead of scanning every job", async () => {
    const db = await testDb();
    const plan = await db.all<{ detail: string }>(
      sql`EXPLAIN QUERY PLAN UPDATE jobs SET status = 'closed' WHERE company_id = 1 AND status IN ('new', 'seen')`,
    );
    expect(plan.map((p) => p.detail).join(" ")).toMatch(/jobs_company_status/);
  });
});
