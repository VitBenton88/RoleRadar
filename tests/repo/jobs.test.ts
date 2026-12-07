import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { companies, jobs, scores } from "@/lib/db/schema";
import type { JobStatus } from "@/lib/statuses";
import type { NormalizedJob } from "@/lib/pipeline/normalize";
import { closeJob, closeMissingJobs, countJobs, getJob, listJobs, markSeen, parseJobId, restoreJobStatus, setJobStatus, upsertJobs } from "@/lib/repo/jobs";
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

    // a differently worded company and location still match (see dedupeHash)
    const res = await upsertJobs(db, [job({ source: "remotive", company: "Acme, Inc.", locationText: "USA" })], 9000);
    expect(res).toEqual({ inserted: 0, updated: 1 });

    const all = await listJobs(db, {});
    expect(all).toHaveLength(1);
    expect(all[0].sources).toEqual(["greenhouse", "remotive"]);
    expect(all[0].status).toBe("seen");
    expect(all[0].firstSeenAt).toBe(5000);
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
    expect((await listJobs(db, { q: "b front" })).map((j) => j.title)).toEqual(["B Frontend"]);
    expect((await listJobs(db, {}))[0].score).toBe(90);
  });

  it("searches applied jobs only, and counts them with the same filters", async () => {
    const db = await testDb();
    await upsertJobs(db, [job({ title: "React Frontend", company: "Acme" })], 1);
    await upsertJobs(db, [job({ title: "Vue Frontend", company: "Globex" })], 2);
    await upsertJobs(db, [job({ title: "React UI Engineer", company: "Initech" })], 3);
    const byTitle = Object.fromEntries((await listJobs(db, {})).map((j) => [j.title, j.id]));
    await setJobStatus(db, byTitle["React Frontend"], "applied");
    await setJobStatus(db, byTitle["Vue Frontend"], "applied");

    const found = await listJobs(db, { status: "applied", q: "react" });
    expect(found.map((j) => j.title)).toEqual(["React Frontend"]); // the other React job isn't applied
    expect((await listJobs(db, { status: "applied", q: "globex" })).map((j) => j.title)).toEqual(["Vue Frontend"]);
    expect(await countJobs(db, { status: "applied" })).toBe(2);
    expect(await countJobs(db, { status: "applied", q: "react" })).toBe(found.length);
    expect(await countJobs(db, {})).toBe(3);
  });

  it("can order by most recently applied, ahead of best match", async () => {
    const db = await testDb();
    await upsertJobs(db, [job({ title: "A Frontend" }), job({ title: "B Frontend" }), job({ title: "C Frontend" })], 1);
    const byTitle = Object.fromEntries((await listJobs(db, {})).map((j) => [j.title, j.id]));
    await db.insert(scores).values({ jobId: byTitle["A Frontend"], score: 95, reasons: [], redFlags: [], model: "t", createdAt: 1 });
    await setJobStatus(db, byTitle["A Frontend"], "applied", 100);
    await setJobStatus(db, byTitle["B Frontend"], "applied", 300);
    await setJobStatus(db, byTitle["C Frontend"], "applied", 200);

    const recent = await listJobs(db, { status: "applied", order: "recentlyApplied" });
    expect(recent.map((j) => j.title)).toEqual(["B Frontend", "C Frontend", "A Frontend"]);
    expect((await listJobs(db, { status: "applied" }))[0].title).toBe("A Frontend"); // the default is still best match
  });

  it("postedSince keeps jobs posted (or, if undated, first seen) at or after the cutoff", async () => {
    const db = await testDb();
    await upsertJobs(db, [job({ title: "Old Frontend", postedAt: 100 })], 900);
    await upsertJobs(db, [job({ title: "New Frontend", postedAt: 600 })], 900);
    await upsertJobs(db, [job({ title: "Undated Frontend", postedAt: null })], 700);
    expect((await listJobs(db, { postedSince: 500 })).map((j) => j.title)).toEqual(["New Frontend", "Undated Frontend"]);
  });

  it("offset skips that many rows in best-match order, and countJobs ignores it", async () => {
    const db = await testDb();
    await upsertJobs(db, [job({ title: "A Frontend" })], 3);
    await upsertJobs(db, [job({ title: "B Frontend" })], 2);
    await upsertJobs(db, [job({ title: "C Frontend" })], 1);
    expect((await listJobs(db, { limit: 2, offset: 1 })).map((j) => j.title)).toEqual(["B Frontend", "C Frontend"]);
    expect(await listJobs(db, { offset: 3 })).toEqual([]);
    expect(await countJobs(db, { limit: 1, offset: 2 })).toBe(3);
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

describe("markSeen (opening a job)", () => {
  async function oneJob() {
    const db = await testDb();
    await upsertJobs(db, [job()], 1000);
    const [{ id }] = await listJobs(db, {});
    return { db, id };
  }

  it("marks a new job seen", async () => {
    const { db, id } = await oneJob();
    expect(await markSeen(db, id)).toBe("marked");
    expect((await getJob(db, id))?.status).toBe("seen");
  });

  it("leaves a job that moved on since (e.g. in another tab) exactly as it is", async () => {
    const { db, id } = await oneJob();
    await setJobStatus(db, id, "applied", 5000);
    expect(await markSeen(db, id)).toBe("unchanged");
    expect(await getJob(db, id)).toMatchObject({ status: "applied", appliedAt: 5000 });

    await setJobStatus(db, id, "closed");
    expect(await markSeen(db, id)).toBe("unchanged");
    expect((await getJob(db, id))?.status).toBe("closed");
  });

  it("reports a job that doesn't exist", async () => {
    const { db } = await oneJob();
    expect(await markSeen(db, 9999)).toBe("missing");
  });
});

describe("restoreJobStatus (undo)", () => {
  async function oneJob() {
    const db = await testDb();
    await upsertJobs(db, [job()]);
    const [j] = await listJobs(db, {});
    return { db, id: j.id };
  }

  it("puts a dismissed job back to new", async () => {
    const { db, id } = await oneJob();
    await setJobStatus(db, id, "dismissed");
    expect(await restoreJobStatus(db, id, { status: "new", appliedAt: null }, "dismissed")).toBe("restored");
    expect(await getJob(db, id)).toMatchObject({ status: "new", appliedAt: null });
  });

  it("restores the original applied date exactly", async () => {
    const { db, id } = await oneJob();
    await setJobStatus(db, id, "applied", 5000);
    await setJobStatus(db, id, "seen", 9000);
    expect(await restoreJobStatus(db, id, { status: "applied", appliedAt: 5000 }, "seen")).toBe("restored");
    expect(await getJob(db, id)).toMatchObject({ status: "applied", appliedAt: 5000 });
  });

  it("clears the applied date when restoring an unapplied status", async () => {
    const { db, id } = await oneJob();
    await setJobStatus(db, id, "applied", 5000);
    expect(await restoreJobStatus(db, id, { status: "seen", appliedAt: null }, "applied")).toBe("restored");
    expect(await getJob(db, id)).toMatchObject({ status: "seen", appliedAt: null });
  });

  it("refuses when the job changed since (e.g. the worker closed it)", async () => {
    const { db, id } = await oneJob();
    await setJobStatus(db, id, "dismissed");
    await setJobStatus(db, id, "closed");
    expect(await restoreJobStatus(db, id, { status: "new", appliedAt: null }, "dismissed")).toBe("conflict");
    expect((await getJob(db, id))?.status).toBe("closed");
  });

  it("reports a job that doesn't exist", async () => {
    const { db } = await oneJob();
    expect(await restoreJobStatus(db, 9999, { status: "new", appliedAt: null }, "dismissed")).toBe("missing");
  });
});

/** Companies 7 and 8, so jobs can point at them. */
async function withCompanies(db: Awaited<ReturnType<typeof testDb>>) {
  await db.insert(companies).values([
    { id: 7, name: "Acme", ats: "greenhouse", slug: "acme" },
    { id: 8, name: "Other", ats: "lever", slug: "other" },
  ]);
}

describe("closeJob (you mark a posting closed)", () => {
  async function oneJob() {
    const db = await testDb();
    await upsertJobs(db, [job()]);
    const [j] = await listJobs(db, {});
    return { db, id: j.id };
  }
  const all = { status: ["new", "seen", "queued", "applied", "dismissed", "closed"] as JobStatus[] };

  it("closes seen, queued and dismissed jobs and remembers you did it", async () => {
    for (const status of ["seen", "queued", "dismissed"] as const) {
      const { db, id } = await oneJob();
      await setJobStatus(db, id, status);
      expect(await closeJob(db, id)).toBe("closed");
      expect(await getJob(db, id)).toMatchObject({ status: "closed", closedByUser: true, appliedAt: null });
    }
  });

  it("refuses to close an applied job, keeping its date", async () => {
    const { db, id } = await oneJob();
    await setJobStatus(db, id, "applied", 5000);
    expect(await closeJob(db, id)).toBe("applied");
    expect(await getJob(db, id)).toMatchObject({ status: "applied", appliedAt: 5000, closedByUser: false });
  });

  it("reports a job that doesn't exist", async () => {
    const { db } = await oneJob();
    expect(await closeJob(db, 9999)).toBe("missing");
  });

  it("forgets who closed it once the job gets any other status", async () => {
    const { db, id } = await oneJob();
    await closeJob(db, id);
    await setJobStatus(db, id, "seen");
    expect(await getJob(db, id)).toMatchObject({ status: "seen", closedByUser: false });
  });

  it("undo puts it back and clears the flag", async () => {
    const { db, id } = await oneJob();
    await setJobStatus(db, id, "queued");
    await closeJob(db, id);
    expect(await restoreJobStatus(db, id, { status: "queued", appliedAt: null }, "closed")).toBe("restored");
    expect(await getJob(db, id)).toMatchObject({ status: "queued", closedByUser: false });
  });

  it("undo never reopens a job the worker closed", async () => {
    const { db, id } = await oneJob();
    await setJobStatus(db, id, "closed");
    expect(await restoreJobStatus(db, id, { status: "seen", appliedAt: null }, "closed")).toBe("conflict");
    expect((await getJob(db, id))?.status).toBe("closed");
  });

  it("stays closed when a feed or its own company's board returns it again", async () => {
    const { db, id } = await oneJob();
    await withCompanies(db);
    await db.update(jobs).set({ companyId: 7 }).where(eq(jobs.id, id));
    await closeJob(db, id);
    await upsertJobs(db, [job({ source: "remotive" })]);
    await upsertJobs(db, [{ ...job({ source: "greenhouse" }), companyId: 7 }]);
    const [j] = await listJobs(db, all);
    expect(j).toMatchObject({ status: "closed", closedByUser: true });
    expect(j.sources).toEqual(["greenhouse", "remotive"]);
  });
});

describe("reopening jobs the worker closed", () => {
  async function workerClosed(companyId: number | null) {
    const db = await testDb();
    await upsertJobs(db, [job()]);
    const [j] = await listJobs(db, {});
    await withCompanies(db);
    if (companyId !== null) await db.update(jobs).set({ companyId }).where(eq(jobs.id, j.id));
    await setJobStatus(db, j.id, "closed");
    return { db, id: j.id };
  }

  it("reopens as seen when its own company's board lists it again", async () => {
    const { db, id } = await workerClosed(7);
    await upsertJobs(db, [{ ...job(), companyId: 7 }]);
    expect((await getJob(db, id))?.status).toBe("seen");
  });

  it("stays closed when an aggregator feed repeats it", async () => {
    const { db, id } = await workerClosed(7);
    await upsertJobs(db, [job({ source: "remotive" })]);
    expect((await getJob(db, id))?.status).toBe("closed");
  });

  it("stays closed when a different company's board returns the same job", async () => {
    const { db, id } = await workerClosed(7);
    await upsertJobs(db, [{ ...job(), companyId: 8 }]);
    expect((await getJob(db, id))?.status).toBe("closed");
  });
});

describe("upsertJobs from sources running at once", () => {
  it("lets two sources add the same new job without failing", async () => {
    const db = await testDb();
    const results = await Promise.all([
      upsertJobs(db, [job({ source: "remotive" })], 1),
      upsertJobs(db, [{ ...job(), companyId: null }], 1),
    ]);
    expect(results.map((r) => r.inserted).sort()).toEqual([0, 1]);
    const all = await listJobs(db, {});
    expect(all).toHaveLength(1);
    expect([...all[0].sources].sort()).toEqual(["greenhouse", "remotive"]);
  });
});

describe("a job an aggregator found first", () => {
  it("is linked to its company when the company's own board lists it", async () => {
    const db = await testDb();
    await withCompanies(db);
    await upsertJobs(db, [job({ source: "jsearch", applyUrl: "https://aggregator.example/acme-frontend" })]);
    await upsertJobs(db, [{ ...job(), companyId: 7 }]);
    const [row] = await listJobs(db, {});
    expect(row.companyId).toBe(7);
    expect(row.applyUrl).toBe("https://boards.greenhouse.io/acme/jobs/1");

    // Now it retires when it leaves that board.
    expect(await closeMissingJobs(db, 7, ["some-other-hash"])).toBe(1);
  });

  it("keeps the company it already has", async () => {
    const db = await testDb();
    await withCompanies(db);
    await upsertJobs(db, [{ ...job(), companyId: 7 }]);
    await upsertJobs(db, [{ ...job({ applyUrl: "https://jobs.lever.co/other/1" }), companyId: 8 }]);
    const [row] = await listJobs(db, {});
    expect(row.companyId).toBe(7);
    expect(row.applyUrl).toBe("https://boards.greenhouse.io/acme/jobs/1");
  });
});

describe("closeMissingJobs", () => {
  async function board() {
    const db = await testDb();
    await withCompanies(db);
    const titles = ["Frontend Engineer", "React Developer", "Fullstack Engineer", "UI Engineer"];
    await upsertJobs(db, titles.map((title) => ({ ...job({ title }), companyId: 7 })));
    const rows = await listJobs(db, {});
    const byTitle = (t: string) => rows.find((r) => r.title === t)!;
    return { db, byTitle };
  }

  it("closes new and seen jobs that left the board, and leaves queued and applied ones", async () => {
    const { db, byTitle } = await board();
    await setJobStatus(db, byTitle("React Developer").id, "seen");
    await setJobStatus(db, byTitle("Fullstack Engineer").id, "queued");
    await setJobStatus(db, byTitle("UI Engineer").id, "applied");

    expect(await closeMissingJobs(db, 7, [byTitle("Frontend Engineer").dedupeHash])).toBe(1);
    expect((await getJob(db, byTitle("React Developer").id))?.status).toBe("closed");
    expect((await getJob(db, byTitle("Frontend Engineer").id))?.status).toBe("new");
    expect((await getJob(db, byTitle("Fullstack Engineer").id))?.status).toBe("queued");
    expect((await getJob(db, byTitle("UI Engineer").id))?.status).toBe("applied");
  });

  it("closes every open job when none of the board's jobs passed the filters", async () => {
    // The caller skips a board that returned nothing at all; an empty kept list is a real answer.
    const { db } = await board();
    expect(await closeMissingJobs(db, 7, [])).toBe(4);
  });

  it("leaves other companies' jobs alone", async () => {
    const { db } = await board();
    expect(await closeMissingJobs(db, 8, [])).toBe(0);
  });
});

describe("parseJobId", () => {
  it("reads a whole number and rejects anything else", () => {
    expect(parseJobId("42")).toBe(42);
    expect(parseJobId("4.2")).toBeNull();
    expect(parseJobId("abc")).toBeNull();
  });
});
