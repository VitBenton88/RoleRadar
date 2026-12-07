import { describe, expect, it } from "vitest";
import { scores } from "@/lib/db/schema";
import { getDashboard } from "@/lib/repo/dashboard";
import { listJobs, setJobStatus, upsertJobs } from "@/lib/repo/jobs";
import { saveProfile } from "@/lib/repo/profile";
import { recordRun } from "@/lib/repo/runs";
import { GOV_JOBS_KEY, setBoolSetting, setSourceEnabled } from "@/lib/repo/settings";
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
  return db;
}

const idOf = async (db: Awaited<ReturnType<typeof testDb>>, title: string) =>
  (await listJobs(db, {})).find((j) => j.title === title)!.id;

describe("getDashboard", () => {
  it("lists unopened jobs as new, best match first", async () => {
    const db = await seeded();
    await db.insert(scores).values({ jobId: await idOf(db, "Old Frontend"), score: 90, reasons: [], redFlags: [], model: "t", createdAt: T });
    const d = await getDashboard(db, T + 10);
    expect(d.newJobs.map((j) => j.title)).toEqual(["Old Frontend", "New Frontend"]);
  });

  it("keeps opened (read) jobs in New, and counts the unread ones", async () => {
    const db = await seeded();
    expect((await getDashboard(db, T + 10)).unreadCount).toBe(2);
    await setJobStatus(db, await idOf(db, "Old Frontend"), "seen");
    const d = await getDashboard(db, T + 20);
    expect(d.newJobs.map((j) => [j.title, j.status]).sort()).toEqual([
      ["New Frontend", "new"],
      ["Old Frontend", "seen"],
    ]);
    expect(d.unreadCount).toBe(1);
  });

  it("drops a job from New once you act on it", async () => {
    for (const status of ["applied", "queued", "dismissed", "closed"] as const) {
      const db = await seeded();
      await setJobStatus(db, await idOf(db, "Old Frontend"), status);
      expect((await getDashboard(db, T + 10)).newJobs.map((j) => j.title)).toEqual(["New Frontend"]);
    }
  });

  describe("New, 10 a page", () => {
    async function many(n: number) {
      const db = await testDb();
      for (let i = 0; i < n; i++) await upsertJobs(db, [job(`Frontend ${String(i).padStart(2, "0")}`)], T + n - i);
      return db; // unscored, so newest found first: Frontend 00, 01, ...
    }

    it("pages the New list and reports totals across every page", async () => {
      const db = await many(45);
      await setJobStatus(db, await idOf(db, "Frontend 44"), "seen");
      const p1 = await getDashboard(db, T + 100);
      expect(p1.newJobs).toHaveLength(10);
      expect(p1.newJobs[0].title).toBe("Frontend 00");
      expect(p1).toMatchObject({ newTotal: 45, unreadCount: 44, newPage: 1, newPageCount: 5 });
      const p5 = await getDashboard(db, T + 100, { newPage: 5 });
      expect(p5.newJobs.map((j) => j.title)).toEqual(["Frontend 40", "Frontend 41", "Frontend 42", "Frontend 43", "Frontend 44"]);
      expect(p5.newPage).toBe(5);
    });

    it("clamps a page past the end to the last page", async () => {
      const db = await many(25);
      const d = await getDashboard(db, T + 100, { newPage: 99 });
      expect(d).toMatchObject({ newPage: 3, newPageCount: 3 });
      expect(d.newJobs).toHaveLength(5);
    });

    it("has one empty page when nothing is new", async () => {
      const d = await getDashboard(await testDb(), T, { newPage: 4 });
      expect(d).toMatchObject({ newJobs: [], newTotal: 0, unreadCount: 0, newPage: 1, newPageCount: 1 });
    });

    it("acting on a job lowers the total", async () => {
      const db = await many(11);
      await setJobStatus(db, await idOf(db, "Frontend 03"), "dismissed");
      expect(await getDashboard(db, T + 100)).toMatchObject({ newTotal: 10, newPageCount: 1 });
    });
  });

  it("leaves out unopened postings older than 14 days", async () => {
    const db = await seeded();
    expect((await getDashboard(db, T + 15 * 86_400_000)).newJobs).toEqual([]);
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
    expect(d.newJobs.map((j) => j.title)).toEqual(["Old Frontend"]);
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

  it("top matches leave out postings older than 14 days", async () => {
    const db = await testDb();
    const DAY = 86_400_000;
    const now = 100 * DAY;
    await upsertJobs(db, [{ ...job("Stale Frontend"), postedAt: now - 15 * DAY }], now);
    await upsertJobs(db, [{ ...job("Fresh Frontend"), postedAt: now - 3 * DAY }], now);
    await upsertJobs(db, [job("Undated Old Frontend")], now - 20 * DAY); // no postedAt: first seen 20 days ago
    for (const t of ["Stale Frontend", "Fresh Frontend", "Undated Old Frontend"]) {
      await db.insert(scores).values({ jobId: await idOf(db, t), score: 95, reasons: [], redFlags: [], model: "t", createdAt: now });
    }
    expect((await getDashboard(db, now)).topMatches.map((j) => j.title)).toEqual(["Fresh Frontend"]);
  });

  it("lists queued jobs at any age and score, best score first", async () => {
    const db = await seeded();
    await upsertJobs(db, [{ ...job("Ancient Frontend"), postedAt: 1 }], T);
    const ancient = await idOf(db, "Ancient Frontend");
    const old = await idOf(db, "Old Frontend");
    await db.insert(scores).values({ jobId: old, score: 60, reasons: [], redFlags: [], model: "t", createdAt: T });
    await setJobStatus(db, ancient, "queued"); // unscored
    await setJobStatus(db, old, "queued");
    const d = await getDashboard(db, T + 100 * 86_400_000);
    expect(d.queued.map((j) => j.title)).toEqual(["Old Frontend", "Ancient Frontend"]);
    expect(d.newJobs.map((j) => j.title)).not.toContain("Old Frontend");
  });

  it("needsResume is true until a resume is uploaded", async () => {
    const db = await seeded();
    expect((await getDashboard(db, T)).needsResume).toBe(true);
    await saveProfile(db, { resumeText: "React" });
    expect((await getDashboard(db, T)).needsResume).toBe(false);
  });

  it("counts unscored and scored-today jobs", async () => {
    const db = await seeded();
    const oldId = await idOf(db, "Old Frontend");
    const startOfToday = new Date(T + 10).setHours(0, 0, 0, 0);
    await db.insert(scores).values({ jobId: oldId, score: 50, reasons: [], redFlags: [], model: "t", createdAt: startOfToday + 1 });
    const d = await getDashboard(db, T + 10);
    expect(d.counts).toEqual({ unscored: 1, scoredToday: 1 });
  });

  it("only counts fresh jobs as waiting for a score", async () => {
    const db = await testDb();
    const DAY = 86_400_000;
    const now = 100 * DAY;
    await upsertJobs(db, [{ ...job("Stale Frontend"), postedAt: now - 20 * DAY }], now);
    await upsertJobs(db, [{ ...job("Fresh Frontend"), postedAt: now - DAY }], now);
    expect((await getDashboard(db, now)).counts.unscored).toBe(1);
  });

  it("reports whether the worker is running and when companies are next checked", async () => {
    const { recordHeartbeat } = await import("@/lib/repo/events");
    const db = await testDb();
    const now = new Date(2026, 10, 30, 10, 5).getTime();
    expect((await getDashboard(db, now)).worker).toMatchObject({ running: false, lastSeenAt: null });
    await recordHeartbeat(db, now - 30_000);
    expect((await getDashboard(db, now)).worker).toEqual({
      running: true,
      lastSeenAt: now - 30_000,
      nextCompanyCheckAt: new Date(2026, 10, 30, 10, 20).getTime(),
    });
  });

  it("sourceHealth returns the latest run per source", async () => {
    const db = await testDb();
    await recordRun(db, { source: "hn", fetched: 1, kept: 0, inserted: 0, closed: 0, errors: ["boom"] }, 1, 2);
    await recordRun(db, { source: "hn", fetched: 1, kept: 1, inserted: 0, closed: 0, errors: [] }, 3, 4);
    await recordRun(db, { source: "lever", fetched: 0, kept: 0, inserted: 0, closed: 0, errors: ["x: HTTP 404"] }, 5, 6);
    const health = (await getDashboard(db, T)).sourceHealth;
    expect(health).toEqual([
      { source: "hn", lastRunAt: 3, ok: true, error: null },
      { source: "lever", lastRunAt: 5, ok: false, error: "x: HTTP 404" },
    ]);
  });

  it("leaves usajobs out of sourceHealth while government jobs are off", async () => {
    const db = await testDb();
    await recordRun(db, { source: "usajobs", fetched: 0, kept: 0, inserted: 0, closed: 0, errors: ["no key"] }, 1, 2);
    await recordRun(db, { source: "hn", fetched: 1, kept: 1, inserted: 0, closed: 0, errors: [] }, 3, 4);
    expect((await getDashboard(db, T)).sourceHealth.map((h) => h.source)).toEqual(["hn"]);
    await setBoolSetting(db, GOV_JOBS_KEY, true);
    expect((await getDashboard(db, T)).sourceHealth.map((h) => h.source)).toEqual(["hn", "usajobs"]);
  });

  it("leaves any source out of sourceHealth while it's off, and its runs from before it was turned back on", async () => {
    const db = await testDb();
    await recordRun(db, { source: "remotive", fetched: 0, kept: 0, inserted: 0, closed: 0, errors: ["boom"] }, 1, 2);
    await recordRun(db, { source: "hn", fetched: 1, kept: 1, inserted: 0, closed: 0, errors: [] }, 3, 4);
    await setSourceEnabled(db, "remotive", false, 5);
    expect((await getDashboard(db, T)).sourceHealth.map((h) => h.source)).toEqual(["hn"]);
    await setSourceEnabled(db, "remotive", true, 10);
    expect((await getDashboard(db, T)).sourceHealth.map((h) => h.source)).toEqual(["hn"]);
    await recordRun(db, { source: "remotive", fetched: 3, kept: 1, inserted: 1, closed: 0, errors: [] }, 20, 21);
    expect((await getDashboard(db, T)).sourceHealth.map((h) => h.source)).toEqual(["hn", "remotive"]);
  });

  it("keeps runs from a source that has no toggle", async () => {
    const db = await testDb();
    await recordRun(db, { source: "legacy", fetched: 0, kept: 0, inserted: 0, closed: 0, errors: [] }, 1, 2);
    expect((await getDashboard(db, T)).sourceHealth.map((h) => h.source)).toEqual(["legacy"]);
  });

  it("hides a usajobs run from before government jobs were turned on, until a new run", async () => {
    const db = await testDb();
    await recordRun(db, { source: "usajobs", fetched: 0, kept: 0, inserted: 0, closed: 0, errors: ["no key"] }, 1, 2);
    await setSourceEnabled(db, "usajobs", true, 10);
    expect((await getDashboard(db, T)).sourceHealth.map((h) => h.source)).toEqual([]);
    await recordRun(db, { source: "usajobs", fetched: 3, kept: 1, inserted: 1, closed: 0, errors: [] }, 20, 21);
    expect((await getDashboard(db, T)).sourceHealth.map((h) => h.source)).toEqual(["usajobs"]);
  });
});
