import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vitest";
import { migrate } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { scores } from "@/lib/db/schema";
import type { NormalizedJob } from "@/lib/pipeline/normalize";
import { logEvent, recordHeartbeat } from "@/lib/repo/events";
import { setJobStatus, upsertJobs } from "@/lib/repo/jobs";
import { dataVersion, liveSnapshot } from "@/lib/repo/live";
import type { Db } from "@/lib/db/client";
import { testDb } from "../helpers/db";
import { idsByTitle } from "../helpers/jobs";
import { tempDirs } from "../helpers/tmp";

const DAY = 86_400_000;
const NOW = 100 * DAY;

function job(title: string, over: Partial<NormalizedJob> & { locClass?: "remote_us" | "reject" } = {}) {
  return {
    source: "greenhouse",
    company: "Acme",
    title,
    locationText: "Remote - US",
    remote: true,
    description: "",
    applyUrl: `https://boards.greenhouse.io/acme/jobs/${title}`,
    ats: "greenhouse" as const,
    postedAt: NOW - DAY,
    locClass: "remote_us" as const,
    ...over,
  };
}

const idOf = async (db: Db, title: string) => (await idsByTitle(db))[title];

describe("liveSnapshot", () => {
  it("lists only fresh, visible jobs that are still new", async () => {
    const db = await testDb();
    await upsertJobs(db, [job("Fresh"), job("Old", { postedAt: NOW - 30 * DAY }), job("Seen"), job("Rejected", { locClass: "reject" })], NOW);
    await setJobStatus(db, await idOf(db, "Seen"), "seen");

    const snap = await liveSnapshot(db, NOW);
    expect(snap.newIds).toEqual([await idOf(db, "Fresh")]);
  });

  it("changes its jobs key when a job arrives or gets scored", async () => {
    const db = await testDb();
    await upsertJobs(db, [job("A")], NOW);
    const before = await liveSnapshot(db, NOW);

    await upsertJobs(db, [job("B")], NOW);
    const added = await liveSnapshot(db, NOW);
    expect(added.jobs).not.toBe(before.jobs);

    await db.insert(scores).values({ jobId: await idOf(db, "A"), score: 80, reasons: [], redFlags: [], model: "m", createdAt: NOW });
    expect((await liveSnapshot(db, NOW)).jobs).not.toBe(added.jobs);
  });

  it("changes its status key on worker activity but not on the minute heartbeat", async () => {
    const db = await testDb();
    const before = await liveSnapshot(db, NOW);
    await recordHeartbeat(db, NOW);
    expect((await liveSnapshot(db, NOW)).status).toBe(before.status);

    await logEvent(db, { kind: "run", level: "info", message: "ran" }, NOW);
    const after = await liveSnapshot(db, NOW);
    expect(after.status).not.toBe(before.status);
    expect(after.jobs).toBe(before.jobs);
  });
});

describe("dataVersion", () => {
  const tempDir = tempDirs("roleradar-live-");

  it("changes when another connection (the worker) commits", async () => {
    const dir = tempDir();
    const url = `file:${path.join(dir, "db.sqlite")}`;
    const web = drizzle(createClient({ url }), { schema });
    const worker = drizzle(createClient({ url }), { schema });
    await migrate(worker);

    const before = await dataVersion(web);
    expect(await dataVersion(web)).toBe(before);
    await logEvent(worker, { kind: "run", level: "info", message: "ran" });
    expect(await dataVersion(web)).not.toBe(before);
  });
});
