import { describe, expect, it } from "vitest";
import { runs } from "@/lib/db/schema";
import { filterJobs, ingestBoardSource, ingestCompanySource } from "@/lib/pipeline/ingest";
import type { NormalizedJob } from "@/lib/pipeline/normalize";
import { listCompanies, seedCompanies, setCompanyStatus } from "@/lib/repo/companies";
import { listJobs } from "@/lib/repo/jobs";
import { greenhouse } from "@/lib/sources/greenhouse";
import type { BoardSource } from "@/lib/sources/types";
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
    expect(res).toEqual({ source: "fake", fetched: 2, kept: 1, errors: [] });
    const [run] = await db.select().from(runs);
    expect(run).toMatchObject({ ok: true, error: null });
  });

  it("records a whole-source failure without throwing", async () => {
    const db = await testDb();
    const src: BoardSource = { name: "down", fetchAll: async () => Promise.reject(new Error("HTTP 503")) };
    const res = await ingestBoardSource(db, src);
    expect(res.errors).toEqual(["HTTP 503"]);
    const [run] = await db.select().from(runs);
    expect(run).toMatchObject({ ok: false, error: "HTTP 503" });
  });
});

