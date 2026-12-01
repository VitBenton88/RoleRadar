import { describe, expect, it } from "vitest";
import { scores } from "@/lib/db/schema";
import type { NormalizedJob } from "@/lib/pipeline/normalize";
import { getJob, listJobs, setJobStatus, upsertJobs } from "@/lib/repo/jobs";
import { testDb } from "../helpers/db";

function job(over: Partial<NormalizedJob> = {}): NormalizedJob & { locClass: "remote_us" } {
  return {
    source: "greenhouse",
    company: "Acme",
    title: "Frontend Engineer",
    locationText: "Remote - US",
    remote: true,
    description: "Build UIs",
    applyUrl: "https://boards.greenhouse.io/acme/jobs/1",
    ats: "greenhouse",
    postedAt: 1000,
    locClass: "remote_us",
    ...over,
  };
}

describe("upsertJobs", () => {
  it("inserts new jobs as status new", async () => {
    const db = await testDb();
    expect(await upsertJobs(db, [job()], 5000)).toEqual({ inserted: 1, updated: 0 });
    const [row] = await listJobs(db, {});
    expect(row.status).toBe("new");
    expect(row.firstSeenAt).toBe(5000);
    expect(row.sources).toEqual(["greenhouse"]);
  });

  it("re-seeing a job merges sources without resetting it", async () => {
    const db = await testDb();
    await upsertJobs(db, [job()], 5000);
    const [first] = await listJobs(db, {});
    await setJobStatus(db, first.id, "seen");

    const res = await upsertJobs(db, [job({ source: "remotive", company: " ACME " })], 9000);
    expect(res).toEqual({ inserted: 0, updated: 1 });

    const all = await listJobs(db, {});
    expect(all).toHaveLength(1);
    expect(all[0].sources).toEqual(["greenhouse", "remotive"]);
    expect(all[0].status).toBe("seen");
    expect(all[0].firstSeenAt).toBe(5000);
  });

  it("merges the same role from another source with a differently worded company and location", async () => {
    const db = await testDb();
    await upsertJobs(db, [job()], 1);
    const res = await upsertJobs(db, [job({ source: "remotive", company: "Acme, Inc.", locationText: "USA" })], 2);
    expect(res).toEqual({ inserted: 0, updated: 1 });
    expect((await listJobs(db, {}))[0].sources).toEqual(["greenhouse", "remotive"]);
  });

  it("does not duplicate a source on repeat polls", async () => {
    const db = await testDb();
    await upsertJobs(db, [job()], 1);
    await upsertJobs(db, [job()], 2);
    expect((await listJobs(db, {}))[0].sources).toEqual(["greenhouse"]);
  });

  it("collapses duplicates inside one batch", async () => {
    const db = await testDb();
    expect(await upsertJobs(db, [job(), job({ source: "hn" })], 1)).toEqual({ inserted: 1, updated: 1 });
    expect((await listJobs(db, {}))[0].sources).toEqual(["greenhouse", "hn"]);
  });
});

describe("listJobs", () => {
  it("sorts by score desc with unscored last, then newest first, and filters", async () => {
    const db = await testDb();
    await upsertJobs(db, [job({ title: "A Frontend" })], 1);
    await upsertJobs(db, [job({ title: "B Frontend" })], 2);
    await upsertJobs(db, [job({ title: "C Frontend", locationText: "Miami, FL" }) as never], 3);
    const byTitle = Object.fromEntries((await listJobs(db, {})).map((j) => [j.title, j.id]));
    await db.insert(scores).values([
      { jobId: byTitle["A Frontend"], score: 90, reasons: [], redFlags: [], model: "t", createdAt: 1 },
      { jobId: byTitle["B Frontend"], score: 60, reasons: [], redFlags: [], model: "t", createdAt: 1 },
    ]);

    expect((await listJobs(db, {})).map((j) => j.title)).toEqual(["A Frontend", "B Frontend", "C Frontend"]);
    expect((await listJobs(db, { minScore: 70 })).map((j) => j.title)).toEqual(["A Frontend"]);
    expect((await listJobs(db, { since: 2 })).map((j) => j.title)).toEqual(["C Frontend"]);
    expect((await listJobs(db, { q: "b front" })).map((j) => j.title)).toEqual(["B Frontend"]);
    expect((await listJobs(db, {}))[0].score).toBe(90);
  });

  it("sort newest orders by posted date, falling back to first seen, ignoring score", async () => {
    const db = await testDb();
    await upsertJobs(db, [job({ title: "Old Frontend", postedAt: 1_000 })], 50_000);
    await upsertJobs(db, [job({ title: "Fresh Frontend", postedAt: 9_000 })], 50_000);
    await upsertJobs(db, [job({ title: "Undated Frontend", postedAt: null })], 5_000);
    const byTitle = Object.fromEntries((await listJobs(db, {})).map((j) => [j.title, j.id]));
    await db.insert(scores).values({ jobId: byTitle["Old Frontend"], score: 99, reasons: [], redFlags: [], model: "t", createdAt: 1 });

    expect((await listJobs(db, { sort: "newest" })).map((j) => j.title)).toEqual([
      "Fresh Frontend",
      "Undated Frontend",
      "Old Frontend",
    ]);
    expect((await listJobs(db, { sort: "score" }))[0].title).toBe("Old Frontend");
  });

  it("postedSince keeps jobs posted (or, if undated, first seen) at or after the cutoff", async () => {
    const db = await testDb();
    await upsertJobs(db, [job({ title: "Old Frontend", postedAt: 100 })], 900);
    await upsertJobs(db, [job({ title: "New Frontend", postedAt: 600 })], 900);
    await upsertJobs(db, [job({ title: "Undated Frontend", postedAt: null })], 700);
    expect((await listJobs(db, { postedSince: 500, sort: "newest" })).map((j) => j.title)).toEqual([
      "Undated Frontend",
      "New Frontend",
    ]);
  });

  it("getJob returns null for a missing id", async () => {
    expect(await getJob(await testDb(), 999)).toBeNull();
  });
});

describe("rejected jobs", () => {
  it("are hidden from listJobs unless asked for", async () => {
    const db = await testDb();
    await upsertJobs(db, [job(), { ...job({ title: "Other Frontend" }), locClass: "reject" as never }]);
    expect((await listJobs(db, {})).map((j) => j.title)).toEqual(["Frontend Engineer"]);
    expect((await listJobs(db, { locClass: "reject" })).map((j) => j.title)).toEqual(["Other Frontend"]);
  });
});

describe("isPatchableStatus", () => {
  it("accepts only seen, dismissed, queued, applied", async () => {
    const { isPatchableStatus } = await import("@/lib/repo/jobs");
    expect(["seen", "dismissed", "queued", "applied"].every(isPatchableStatus)).toBe(true);
    expect(isPatchableStatus("new")).toBe(false);
    expect(isPatchableStatus(5)).toBe(false);
  });
});

describe("applied tracking", () => {
  it("stamps appliedAt when marked applied and clears it when unchecked", async () => {
    const db = await testDb();
    await upsertJobs(db, [job()]);
    const [j] = await listJobs(db, {});
    await setJobStatus(db, j.id, "applied", 5000);
    expect(await getJob(db, j.id)).toMatchObject({ status: "applied", appliedAt: 5000 });
    await setJobStatus(db, j.id, "seen", 6000);
    expect(await getJob(db, j.id)).toMatchObject({ status: "seen", appliedAt: null });
  });

  it("re-marking an applied job keeps its original date", async () => {
    const db = await testDb();
    await upsertJobs(db, [job()]);
    const [j] = await listJobs(db, {});
    await setJobStatus(db, j.id, "applied", 5000);
    await setJobStatus(db, j.id, "applied", 9000);
    expect((await getJob(db, j.id))?.appliedAt).toBe(5000);
  });

  it("sort 'applied' lists most recently applied first", async () => {
    const db = await testDb();
    await upsertJobs(db, [job({ title: "A Frontend" }), job({ title: "B Frontend" })]);
    const ids = Object.fromEntries((await listJobs(db, {})).map((j) => [j.title, j.id]));
    await setJobStatus(db, ids["A Frontend"], "applied", 1000);
    await setJobStatus(db, ids["B Frontend"], "applied", 2000);
    expect((await listJobs(db, { status: "applied", sort: "applied" })).map((j) => j.title)).toEqual([
      "B Frontend",
      "A Frontend",
    ]);
  });
});

describe("listJobs payload and search", () => {
  it("leaves out the description, which list pages never show", async () => {
    const db = await testDb();
    await upsertJobs(db, [job({ description: "x".repeat(5000) })]);
    const [row] = await listJobs(db, {});
    expect(row).not.toHaveProperty("description");
    expect((await getJob(db, row.id))?.description).toHaveLength(5000);
  });

  it("matches _ and % literally instead of dropping them", async () => {
    const db = await testDb();
    await upsertJobs(db, [
      job({ title: "Node_JS Frontend", applyUrl: "https://x/1" }),
      job({ title: "NodeJS Frontend", applyUrl: "https://x/2" }),
      job({ title: "Frontend 100% Remote", applyUrl: "https://x/3" }),
      job({ title: "Frontend 1000 Remote", applyUrl: "https://x/4" }),
    ]);
    expect((await listJobs(db, { q: "node_js" })).map((j) => j.title)).toEqual(["Node_JS Frontend"]);
    expect((await listJobs(db, { q: "100%" })).map((j) => j.title)).toEqual(["Frontend 100% Remote"]);
  });
});
