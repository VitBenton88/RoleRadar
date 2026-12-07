import { describe, expect, it } from "vitest";
import { runs, type JobStatus } from "@/lib/db/schema";
import { filterJobs, ingestBoardSource, ingestCompanySource } from "@/lib/pipeline/ingest";
import type { NormalizedJob } from "@/lib/pipeline/normalize";
import { listCompanies, seedCompanies, setCompanyStatus } from "@/lib/repo/companies";
import { closeJob, listJobs, setJobStatus } from "@/lib/repo/jobs";
import { greenhouse } from "@/lib/sources/greenhouse";
import { PartialFetchError, type BoardSource } from "@/lib/sources/types";
import { testDb } from "../helpers/db";
import { fixture, routeFetch } from "../helpers/fetch";

const base: NormalizedJob = {
  source: "t",
  company: "Acme",
  title: "Frontend Engineer",
  locationText: "Miami, FL",
  remote: false,
  description: "",
  applyUrl: "https://x",
  ats: "other",
  postedAt: null,
};

describe("filterJobs", () => {
  it("keeps relevant titles in eligible locations and tags locClass", () => {
    const out = filterJobs([
      base,
      { ...base, title: "Engineering Manager" },
      { ...base, locationText: "Remote (EMEA)" },
      { ...base, locationText: "" },
    ]);
    expect(out.map((j) => [j.title, j.locationText, j.locClass])).toEqual([
      ["Frontend Engineer", "Miami, FL", "south_florida"],
      ["Frontend Engineer", "", "unknown"],
    ]);
  });
});

describe("filterJobs federal titles", () => {
  it("accepts IT Specialist (APPSW) only from USAJOBS", () => {
    const appsw = { ...base, title: "IT Specialist (APPSW)" };
    expect(filterJobs([{ ...appsw, source: "usajobs" }, { ...appsw, source: "remotive" }]).map((j) => j.source)).toEqual(["usajobs"]);
  });
});

describe("filterJobs apply links", () => {
  it("drops jobs whose apply link isn't http(s) and strips such alternate links", () => {
    const out = filterJobs([
      { ...base, applyUrl: "javascript:alert(1)" },
      { ...base, title: "UI Engineer", applyUrl: "https://ok", altApplyUrls: ["data:text/html,x", "http://alt"] },
    ]);
    expect(out.map((j) => [j.title, j.applyUrl, j.altApplyUrls])).toEqual([["UI Engineer", "https://ok", ["http://alt"]]]);
  });
});

describe("filterJobs text repair", () => {
  it("repairs garbled UTF-8 in titles, companies, locations and descriptions", () => {
    const [out] = filterJobs([
      { ...base, title: "Frontend Engineer â€“ Remote", company: "CafÃ© Co", locationText: "Miami, FL", description: "Weâ€™re hiring" },
    ]);
    expect([out.title, out.company, out.description]).toEqual(["Frontend Engineer – Remote", "Café Co", "We’re hiring"]);
  });
});

describe("filterJobs with region-only titles", () => {
  it("rejects remote jobs whose title names a non-US region when the location is just 'Anywhere'", () => {
    const remote = { ...base, locationText: "Anywhere", remote: true };
    const out = filterJobs([
      { ...remote, title: "Remote Frontend Developer – LatAm (React/Vue/Angular)" },
      { ...remote, title: "(English C1) Senior Full Stack Developer (Greece, remote)" },
      { ...remote, title: "Senior Frontend Engineer (US Remote)" },
      { ...remote, title: "Senior Frontend Engineer" },
    ]);
    expect(out.map((j) => [j.title, j.locClass])).toEqual([
      ["Senior Frontend Engineer (US Remote)", "remote_us"],
      ["Senior Frontend Engineer", "unknown"], // no place anywhere: the LLM decides
    ]);
  });
});

describe("seedCompanies", () => {
  it("inserts once and ignores repeats", async () => {
    const db = await testDb();
    const list = [{ name: "Vercel", ats: "greenhouse" as const, slug: "vercel" }];
    expect(await seedCompanies(db, list)).toBe(1);
    expect(await seedCompanies(db, list)).toBe(0);
    const [c] = await listCompanies(db);
    expect(c).toMatchObject({ slug: "vercel", discoveredVia: "seed", status: "active" });
  });
});

describe("ingestCompanySource", () => {
  it("one failing company does not stop the run", async () => {
    const db = await testDb();
    await seedCompanies(db, [
      { name: "Good", ats: "greenhouse", slug: "good" },
      { name: "Gone", ats: "greenhouse", slug: "gone" },
    ]);
    const fetchFn = routeFetch({ "/boards/good/": { body: fixture("greenhouse.json") }, "/boards/gone/": { body: {}, status: 404 } });

    const res = await ingestCompanySource(db, greenhouse, { fetchFn, now: 1000 });

    expect(res.fetched).toBe(2);
    expect(res.kept).toBeGreaterThan(0);
    expect(res.errors).toHaveLength(1);
    expect(res.errors).toEqual(["gone: HTTP 404"]);

    const [run] = await db.select().from(runs);
    expect(run).toMatchObject({ source: "greenhouse", ok: false, fetched: 2, kept: res.kept });
    expect(run.error).toContain("gone");

    const all = await listCompanies(db);
    expect(all).toHaveLength(2);
    const good = all.find((c) => c.slug === "good")!;
    expect(good.lastCheckedAt).toBe(1000);
    expect(good.lastMatchAt).toBe(1000);
    expect(all.find((c) => c.slug === "gone")!.lastMatchAt).toBeNull();

    const jobs = await listJobs(db, {});
    expect(jobs.map((j) => j.title)).toEqual(["Senior Frontend Engineer"]);
    expect(jobs[0].companyId).toBe(good.id);
  });

  it("skips muted companies and other ATS types", async () => {
    const db = await testDb();
    await seedCompanies(db, [
      { name: "Muted", ats: "greenhouse", slug: "muted" },
      { name: "Lev", ats: "lever", slug: "lev" },
    ]);
    const [muted] = (await listCompanies(db)).filter((c) => c.slug === "muted");
    await setCompanyStatus(db, muted.id, "muted");
    const seen: string[] = [];
    const fetchFn = (async (u: string) => {
      seen.push(String(u));
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;
    const res = await ingestCompanySource(db, greenhouse, { fetchFn });
    expect(seen).toEqual([]);
    expect(res).toMatchObject({ fetched: 0, kept: 0, errors: [] });
  });
});

describe("ingestBoardSource", () => {
  it("filters, upserts and logs an ok run", async () => {
    const db = await testDb();
    const src: BoardSource = {
      name: "fake",
      fetchAll: async () => [base, { ...base, title: "Sales Lead" }],
    };
    const res = await ingestBoardSource(db, src);
    expect(res).toEqual({ source: "fake", fetched: 2, kept: 1, inserted: 1, closed: 0, errors: [] });
    const [run] = await db.select().from(runs);
    expect(run).toMatchObject({ ok: true, error: null });
  });

  it("adds companies found via apply links on matched jobs", async () => {
    const db = await testDb();
    const src: BoardSource = {
      name: "jsearch",
      fetchAll: async () => [
        { ...base, company: "YO AI Labs", altApplyUrls: ["https://job-boards.greenhouse.io/yoailabs/jobs/1"] },
        { ...base, title: "Sales Lead", company: "Skip Co", applyUrl: "https://jobs.lever.co/skipco/1" },
      ],
    };
    const res = await ingestBoardSource(db, src);
    expect(res.discovered).toEqual(["YO AI Labs"]);
    expect((await listCompanies(db)).map((c) => [c.slug, c.discoveredVia])).toEqual([["yoailabs", "jsearch"]]);
  });

  it("records a whole-source failure without throwing", async () => {
    const db = await testDb();
    const src: BoardSource = { name: "down", fetchAll: async () => Promise.reject(new Error("HTTP 503")) };
    const res = await ingestBoardSource(db, src);
    expect(res.errors).toEqual(["HTTP 503"]);
    const [run] = await db.select().from(runs);
    expect(run).toMatchObject({ ok: false, error: "HTTP 503" });
  });

  it("keeps the jobs a source fetched before it failed partway", async () => {
    const db = await testDb();
    const src: BoardSource = {
      name: "partial",
      fetchAll: async () => Promise.reject(new PartialFetchError("query 2: HTTP 500", [base])),
    };
    const res = await ingestBoardSource(db, src);
    expect(res).toMatchObject({ fetched: 1, kept: 1, inserted: 1, errors: ["query 2: HTTP 500"] });
    expect(await listJobs(db, {})).toHaveLength(1);
  });
});


describe("closed postings", () => {
  const gh = (titles: string[]) => ({
    jobs: titles.map((title, i) => ({
      title,
      absolute_url: `https://job-boards.greenhouse.io/acme/jobs/${i}`,
      location: { name: "Remote - US" },
      content: "",
      first_published: "2026-11-01T00:00:00Z",
    })),
  });

  async function setup() {
    const db = await testDb();
    await seedCompanies(db, [{ name: "Acme", ats: "greenhouse", slug: "acme" }]);
    return db;
  }
  const poll = (db: Awaited<ReturnType<typeof testDb>>, body: unknown, status = 200) =>
    ingestCompanySource(db, greenhouse, { fetchFn: routeFetch({ "/boards/acme/": { body, status } }) });

  it("marks a job closed once it disappears from its company's board", async () => {
    const db = await setup();
    const first = await poll(db, gh(["Frontend Engineer", "Fullstack Engineer", "Sales Lead"]));
    expect(first).toMatchObject({ companies: 1, inserted: 2, closed: 0 });
    const second = await poll(db, gh(["Fullstack Engineer", "Sales Lead"]));
    expect(second).toMatchObject({ companies: 1, inserted: 0, closed: 1 });
    const all = await listJobs(db, { status: ["new", "seen", "queued", "applied", "dismissed", "closed"] });
    expect(Object.fromEntries(all.map((j) => [j.title, j.status]))).toEqual({
      "Frontend Engineer": "closed",
      "Fullstack Engineer": "new",
    });
  });

  it("leaves queued and applied jobs alone", async () => {
    const db = await setup();
    await poll(db, gh(["Frontend Engineer"]));
    const [j] = await listJobs(db, {});
    await setJobStatus(db, j.id, "applied");
    await poll(db, gh(["Sales Lead"]));
    expect((await listJobs(db, { status: ["applied"] }))).toHaveLength(1);
  });

  it("does not close anything when the board fails or comes back empty", async () => {
    const db = await setup();
    await poll(db, gh(["Frontend Engineer"]));
    await poll(db, {}, 500);
    await poll(db, { jobs: [] });
    expect((await listJobs(db, {}))[0].status).toBe("new");
  });

  const everything = { status: ["new", "seen", "queued", "applied", "dismissed", "closed"] as JobStatus[] };

  it("keeps a job you closed closed, even while its board still lists it", async () => {
    const db = await setup();
    await poll(db, gh(["Frontend Engineer"]));
    const [j] = await listJobs(db, {});
    await closeJob(db, j.id);
    await poll(db, gh(["Frontend Engineer"]));
    expect(await poll(db, gh(["Sales Lead"]))).toMatchObject({ closed: 0 });
    expect((await listJobs(db, everything))[0]).toMatchObject({ status: "closed", closedByUser: true });
  });

  it("doesn't reopen a closed job just because an aggregator feed repeats it", async () => {
    const db = await setup();
    await poll(db, gh(["Frontend Engineer"]));
    await poll(db, gh(["Sales Lead"]));
    const feed: BoardSource = {
      name: "remotive",
      fetchAll: async () => [{ ...base, source: "remotive", locationText: "Remote - US", applyUrl: "https://remotive.com/1" }],
    };
    await ingestBoardSource(db, feed);
    expect((await listJobs(db, everything))[0].status).toBe("closed");
  });

  it("reopens a closed job that comes back, as seen rather than new", async () => {
    const db = await setup();
    await poll(db, gh(["Frontend Engineer"]));
    await poll(db, gh(["Sales Lead"]));
    await poll(db, gh(["Frontend Engineer"]));
    expect((await listJobs(db, {}))[0].status).toBe("seen");
  });
});
