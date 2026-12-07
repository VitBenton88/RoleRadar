import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { checkIntegrity, getDb, isMigrationRace, maintainDb, migrate } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { jobs } from "@/lib/db/schema";
import { upsertJobs } from "@/lib/repo/jobs";
import { testDb } from "../helpers/db";

const dirs: string[] = [];
/** A temp folder removed after each test. */
const tempDir = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "roleradar-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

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
    const file = path.join(tempDir(), "t.db");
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
    const file = path.join(tempDir(), "race.db");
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
    const file = path.join(tempDir(), "wal.db");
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

  const planOf = async (query: ReturnType<typeof sql>) => {
    const db = await testDb();
    const plan = await db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${query}`);
    return plan.map((p) => p.detail).join(" ");
  };

  it("the live snapshot finds fresh new jobs by index instead of reading every job", async () => {
    // Same shape as liveSnapshot's newIds query (values bound, as drizzle sends them).
    const plan = await planOf(sql`SELECT id FROM jobs WHERE status = ${"new"} AND loc_class <> ${"reject"}
      AND coalesce(posted_at, first_seen_at) >= ${0} ORDER BY +id DESC LIMIT ${500}`);
    expect(plan).toMatch(/USING INDEX jobs_feed/);
  });

  it("fresh job counts look up jobs by index instead of reading every job", async () => {
    const plan = await planOf(sql`SELECT count(*) FROM jobs WHERE status IN (${"new"}, ${"seen"}) AND loc_class <> ${"reject"}
      AND coalesce(posted_at, first_seen_at) >= ${0}`);
    expect(plan).toMatch(/SEARCH jobs USING (COVERING )?INDEX jobs_feed/);
  });
});

describe("maintainDb result", () => {
  it("reports a checkpoint that finished", async () => {
    const file = path.join(tempDir(), "ok.db");
    const db = drizzle(createClient({ url: `file:${file}` }), { schema });
    await migrate(db);
    expect(await maintainDb(db)).toEqual({ checkpointBusy: false });
  });
});

describe("checkIntegrity", () => {
  it("is ok for a healthy database", async () => {
    expect(await checkIntegrity(await testDb())).toBe("ok");
  });
});

describe("migrate's safety copy", () => {
  /** A copy of the migrations folder with only the first `n` migrations, to build an older database. */
  function olderMigrations(n: number) {
    const folder = path.join(tempDir(), "drizzle");
    cpSync(path.join(process.cwd(), "drizzle"), folder, { recursive: true });
    const journalFile = path.join(folder, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalFile, "utf8"));
    journal.entries = journal.entries.slice(0, n);
    writeFileSync(journalFile, JSON.stringify(journal));
    return folder;
  }
  const copies = (dir: string) => readdirSync(dir).filter((f) => f.startsWith("pre-migrate-"));

  it("snapshots the database before applying pending migrations", async () => {
    const file = path.join(tempDir(), "old.db");
    const backups = tempDir();
    const db = drizzle(createClient({ url: `file:${file}` }), { schema });
    await migrate(db, { migrationsFolder: olderMigrations(2) });
    await db.run(sql`INSERT INTO companies (name, ats, slug) VALUES ('Acme', 'greenhouse', 'acme')`);

    await migrate(db, { safetyCopyDir: backups, now: 1_000 });
    const [copy] = copies(backups);
    expect(copy).toMatch(/^pre-migrate-1000-\d+\.db$/);
    expect(statSync(path.join(backups, copy)).mode & 0o777).toBe(0o600);

    // The copy has the data, from before the migrations ran (no applied_at column yet).
    const old = createClient({ url: `file:${path.join(backups, copy)}` });
    const columns = (await old.execute("PRAGMA table_info(jobs)")).rows.map((r) => r.name);
    const companies = (await old.execute("SELECT count(*) AS n FROM companies")).rows[0].n;
    old.close();
    expect(columns).not.toContain("applied_at");
    expect(Number(companies)).toBe(1);
  });

  it("makes no copy when nothing is pending, or for a brand-new database", async () => {
    const backups = tempDir();
    const db = drizzle(createClient({ url: `file:${path.join(tempDir(), "new.db")}` }), { schema });
    await migrate(db, { safetyCopyDir: backups });
    await migrate(db, { safetyCopyDir: backups });
    expect(copies(backups)).toEqual([]);
  });

  it("keeps only the newest 3 copies", async () => {
    const backups = tempDir();
    for (let i = 0; i < 5; i++) {
      const db = drizzle(createClient({ url: `file:${path.join(tempDir(), `old${i}.db`)}` }), { schema });
      await migrate(db, { migrationsFolder: olderMigrations(2) });
      await migrate(db, { safetyCopyDir: backups, now: 1_000 + i });
    }
    expect(copies(backups).map((f) => f.split("-")[2])).toEqual(["1002", "1003", "1004"]);
  });
});
