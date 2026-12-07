import { describe, expect, it } from "vitest";
import { getSetting, setSetting } from "@/lib/repo/settings";
import { takeQuota } from "@/lib/repo/quota";
import { createJsearch, JSEARCH_MONTHLY_CAP, JSEARCH_QUERIES } from "@/lib/sources/jsearch";
import { SourceError } from "@/lib/sources/http";
import { PartialFetchError } from "@/lib/sources/types";
import { testDb } from "../helpers/db";
import { fixture } from "../helpers/fetch";

/** Fetch stub that answers with the fixture and a RapidAPI remaining-quota header. */
function rapid(remaining = 150, body: unknown = fixture("jsearch.json"), resetSeconds = 86_400) {
  const calls: { url: string; headers: Headers }[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers) });
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: {
        "x-ratelimit-requests-remaining": String(remaining),
        "x-ratelimit-requests-reset": String(resetSeconds),
      },
    });
  }) as typeof fetch;
  return Object.assign(fn, { calls });
}

const oneQuery = [{ query: "frontend developer", remote: true }];

describe("jsearch", () => {
  it("maps Google-for-Jobs results, naming the board each came from", async () => {
    const db = await testDb();
    const f = rapid();
    const jobs = await createJsearch(db, { apiKey: "k", queries: oneQuery }).fetchAll(f);

    expect(jobs).toHaveLength(3);
    expect(jobs[1]).toMatchObject({
      source: "jsearch/LinkedIn",
      ats: "other",
      company: "YO AI Labs",
      title: "Frontend / UI Engineer - Remote",
      locationText: "Anywhere",
      remote: true,
      postedAt: 1795651200 * 1000,
    });
    expect(new URL(jobs[1].applyUrl).host).toBe("www.linkedin.com");
    expect(jobs[1].altApplyUrls).toContain("https://job-boards.greenhouse.io/yoailabs/jobs/4455");
    expect(jobs[0].description.length).toBeGreaterThan(0);
  });

  it("calls search-v2 with the key, US, recent postings and the remote flag only for remote queries", async () => {
    const db = await testDb();
    const f = rapid();
    await createJsearch(db, {
      apiKey: "secret",
      queries: [
        { query: "frontend developer", remote: true },
        { query: "frontend developer in West Palm Beach, FL" },
      ],
    }).fetchAll(f);

    const [remote, local] = f.calls.map((c) => new URL(c.url));
    expect(remote.pathname).toBe("/search-v2");
    expect(Object.fromEntries(remote.searchParams)).toMatchObject({
      query: "frontend developer",
      country: "us",
      date_posted: "3days",
      work_from_home: "true",
    });
    expect(local.searchParams.has("work_from_home")).toBe(false);
    expect(local.searchParams.get("date_posted")).toBe("3days");
    expect(f.calls[0].headers.get("x-rapidapi-key")).toBe("secret");
    expect(f.calls[0].headers.get("x-rapidapi-host")).toBe("jsearch.p.rapidapi.com");
  });

  it("records RapidAPI's remaining-requests count", async () => {
    const db = await testDb();
    await createJsearch(db, { apiKey: "k", queries: oneQuery }).fetchAll(rapid(173));
    expect(await getSetting(db, "jsearch:remaining")).toBe("173");
  });

  it("stops at the monthly cap without calling the API", async () => {
    const db = await testDb();
    for (let i = 0; i < JSEARCH_MONTHLY_CAP; i++) await takeQuota(db, "jsearch", JSEARCH_MONTHLY_CAP);
    const f = rapid();
    const err = await createJsearch(db, { apiKey: "k", queries: oneQuery }).fetchAll(f).catch((e) => e);
    expect(f.calls).toHaveLength(0);
    expect(err).toBeInstanceOf(SourceError);
    expect(err.message).toMatch(/monthly limit/i);
  });

  it("pauses when RapidAPI says fewer than 10 requests are left, until its quota resets", async () => {
    const db = await testDb();
    const src = createJsearch(db, { apiKey: "k", queries: oneQuery });
    await src.fetchAll(rapid(9, undefined, 3600)); // RapidAPI: 9 left, resets in an hour

    const f = rapid();
    await expect(src.fetchAll(f)).rejects.toThrow(/9 requests left/);
    expect(f.calls).toHaveLength(0);

    await setSetting(db, "jsearch:resetAt", String(Date.now() - 1)); // the hour has passed
    await src.fetchAll(f);
    expect(f.calls).toHaveLength(1);
  });

  it("returns the results it already paid for when a later search fails", async () => {
    const db = await testDb();
    const ok = rapid();
    let n = 0;
    const f = (async (input: string | URL | Request, init?: RequestInit) =>
      ++n === 1 ? ok(input, init) : new Response("oops", { status: 500 })) as typeof fetch;
    const queries = [oneQuery[0], { query: "full stack developer", remote: true }];

    const err = await createJsearch(db, { apiKey: "k", queries }).fetchAll(f).catch((e) => e);
    expect(err).toBeInstanceOf(PartialFetchError);
    expect(err.jobs).toHaveLength(3);
    expect(err.message).toMatch(/full stack developer.*HTTP 500/);
  });

  it("explains an unreadable response body", async () => {
    const db = await testDb();
    const f = (async () => new Response("<html>gateway</html>", { status: 200 })) as unknown as typeof fetch;
    await expect(createJsearch(db, { apiKey: "k", queries: oneQuery }).fetchAll(f)).rejects.toThrow(
      /frontend developer.*invalid JSON/,
    );
  });

  it("fails clearly when RAPIDAPI_KEY is missing", async () => {
    const db = await testDb();
    await expect(createJsearch(db, { apiKey: undefined, queries: oneQuery }).fetchAll(rapid())).rejects.toThrow(
      /RAPIDAPI_KEY/,
    );
  });

  it("ships the five agreed searches: remote ones look back 3 days, local ones a week", () => {
    expect(JSEARCH_QUERIES.map((q) => [q.query, Boolean(q.remote), q.datePosted ?? "3days"])).toEqual([
      ["frontend developer", true, "3days"],
      ["full stack developer", true, "3days"],
      ["react OR vue developer", true, "3days"],
      ["software developer in Miami, FL", false, "week"],
      ["software developer in West Palm Beach, FL", false, "week"],
    ]);
    expect(JSEARCH_QUERIES.length * 31).toBeLessThanOrEqual(JSEARCH_MONTHLY_CAP);
  });
});
