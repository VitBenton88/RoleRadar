import { describe, expect, it } from "vitest";
import { scores } from "@/lib/db/schema";
import { getDashboard } from "@/lib/repo/dashboard";
import { listJobs, setJobStatus, upsertJobs } from "@/lib/repo/jobs";
import { saveProfile } from "@/lib/repo/profile";
import { recordRun } from "@/lib/repo/runs";
import { setSetting } from "@/lib/repo/settings";
import { testDb } from "../helpers/db";

const T = 1_000_000;

const job = (title: string, locClass: "remote_us" | "reject" = "remote_us") => ({
  source: "t",
  company: "Acme",
  title,
  locationText: "Remote - US",
  remote: true,
  description: "",
  applyUrl: "https://x/" + title,
  ats: "other" as const,
  postedAt: null,
  locClass,
});

async function seeded() {
  const db = await testDb();
  await upsertJobs(db, [job("Old Frontend")], T - 1);
  await upsertJobs(db, [job("New Frontend")], T + 1);
  await setSetting(db, "lastVisitAt", String(T));
  return db;
}

const idOf = async (db: Awaited<ReturnType<typeof testDb>>, title: string) =>
  (await listJobs(db, {})).find((j) => j.title === title)!.id;

describe("getDashboard", () => {
  it("lists only jobs first seen after the last visit as new", async () => {
    const d = await getDashboard(await seeded(), T + 10);
    expect(d.lastVisitAt).toBe(T);
    expect(d.newSinceVisit.map((j) => j.title)).toEqual(["New Frontend"]);
  });

  it("treats everything as new before the first visit", async () => {
    const db = await testDb();
    await upsertJobs(db, [job("A Frontend")], T);
    const d = await getDashboard(db, T);
    expect(d.lastVisitAt).toBeNull();
    expect(d.newSinceVisit).toHaveLength(1);
  });

  it("excludes dismissed and rejected jobs from both lists", async () => {
    const db = await seeded();
    await upsertJobs(db, [job("Rejected Frontend", "reject")], T + 2);
    const newId = await idOf(db, "New Frontend");
    const oldId = await idOf(db, "Old Frontend");
    await db.insert(scores).values([
      { jobId: oldId, score: 90, reasons: [], redFlags: [], model: "t", createdAt: T },
      { jobId: newId, score: 95, reasons: [], redFlags: [], model: "t", createdAt: T },
    ]);
    await setJobStatus(db, newId, "dismissed");

    const d = await getDashboard(db, T + 10);
    expect(d.newSinceVisit).toEqual([]);
    expect(d.topMatches.map((j) => j.title)).toEqual(["Old Frontend"]);
  });

  it("top matches need a score of at least 75 and status new or seen", async () => {
    const db = await seeded();
    const oldId = await idOf(db, "Old Frontend");
    const newId = await idOf(db, "New Frontend");
    await db.insert(scores).values([
      { jobId: oldId, score: 74, reasons: [], redFlags: [], model: "t", createdAt: T },
      { jobId: newId, score: 80, reasons: [], redFlags: [], model: "t", createdAt: T },
    ]);
    expect((await getDashboard(db, T)).topMatches.map((j) => j.title)).toEqual(["New Frontend"]);
    await setJobStatus(db, newId, "applied");
    expect((await getDashboard(db, T)).topMatches).toEqual([]);
  });

  it("needsResume is true until a resume is uploaded", async () => {
    const db = await seeded();
    expect((await getDashboard(db, T)).needsResume).toBe(true);
    await saveProfile(db, { resumeText: "React" });
    expect((await getDashboard(db, T)).needsResume).toBe(false);
  });

  it("counts new, unscored and scored-today jobs", async () => {
    const db = await seeded();
    const oldId = await idOf(db, "Old Frontend");
    const startOfToday = new Date(T + 10).setHours(0, 0, 0, 0);
    await db.insert(scores).values({ jobId: oldId, score: 50, reasons: [], redFlags: [], model: "t", createdAt: startOfToday + 1 });
    const d = await getDashboard(db, T + 10);
    expect(d.counts).toEqual({ new: 2, unscored: 1, scoredToday: 1 });
  });

  it("sourceHealth returns the latest run per source", async () => {
    const db = await testDb();
    await recordRun(db, { source: "hn", fetched: 1, kept: 0, errors: ["boom"] }, 1, 2);
    await recordRun(db, { source: "hn", fetched: 1, kept: 1, errors: [] }, 3, 4);
    await recordRun(db, { source: "lever", fetched: 0, kept: 0, errors: ["x: HTTP 404"] }, 5, 6);
    const health = (await getDashboard(db, T)).sourceHealth;
    expect(health).toEqual([
      { source: "hn", lastRunAt: 3, ok: true, error: null },
      { source: "lever", lastRunAt: 5, ok: false, error: "x: HTTP 404" },
    ]);
  });
});


describe("markVisited", () => {
  it("records the time the page was rendered, so jobs that arrive while it's open stay new", async () => {
    const { markVisited } = await import("@/lib/repo/dashboard");
    const db = await testDb();
    await markVisited(db, T, T + 600_000); // rendered at T, left 10 minutes later
    await upsertJobs(db, [job("Arrived While Open")], T + 300_000);
    const d = await getDashboard(db, T + 700_000);
    expect(d.lastVisitAt).toBe(T);
    expect(d.newSinceVisit.map((j) => j.title)).toEqual(["Arrived While Open"]);
  });

  it("falls back to now for a missing or future render time", async () => {
    const { markVisited } = await import("@/lib/repo/dashboard");
    const db = await testDb();
    await markVisited(db, undefined, T);
    expect((await getDashboard(db, T)).lastVisitAt).toBe(T);
    await markVisited(db, T + 999_999, T + 1);
    expect((await getDashboard(db, T)).lastVisitAt).toBe(T + 1);
  });
});
