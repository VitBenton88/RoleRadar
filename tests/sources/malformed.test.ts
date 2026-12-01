import { describe, expect, it } from "vitest";
import { filterJobs } from "@/lib/pipeline/ingest";
import { ashby } from "@/lib/sources/ashby";
import { greenhouse } from "@/lib/sources/greenhouse";
import { createJsearch } from "@/lib/sources/jsearch";
import { lever } from "@/lib/sources/lever";
import { remoteok } from "@/lib/sources/remoteok";
import { remotive } from "@/lib/sources/remotive";
import { workable } from "@/lib/sources/workable";
import { testDb } from "../helpers/db";
import { stubFetch } from "../helpers/fetch";

/** One posting with missing fields (or not an object at all) must not cost the rest of the batch. */
const titles = (jobs: { title: string }[]) => filterJobs(jobs as never).map((j) => j.title);

describe("sources skip malformed postings instead of failing the batch", () => {
  it("greenhouse", async () => {
    const f = stubFetch({
      jobs: [null, { title: null, absolute_url: "https://a" }, { title: "Frontend Engineer", absolute_url: "https://b", location: { name: "Remote - US" } }],
    });
    expect(titles(await greenhouse.fetchCompany("acme", "Acme", f))).toEqual(["Frontend Engineer"]);
  });

  it("lever", async () => {
    const f = stubFetch([
      { text: null, hostedUrl: "https://a" },
      { text: "Frontend Engineer", hostedUrl: null },
      { text: "UI Engineer", hostedUrl: "https://b", workplaceType: "remote", categories: { location: "US" } },
    ]);
    expect(titles(await lever.fetchCompany("acme", "Acme", f))).toEqual(["UI Engineer"]);
  });

  it("ashby", async () => {
    const f = stubFetch({
      jobs: [{ title: undefined, jobUrl: "https://a" }, { title: "Frontend Engineer", jobUrl: "https://b", isRemote: true, location: "United States" }],
    });
    expect(titles(await ashby.fetchCompany("acme", "Acme", f))).toEqual(["Frontend Engineer"]);
  });

  it("workable", async () => {
    const f = stubFetch({
      jobs: [{ title: 42, url: "https://a" }, { title: "Frontend Engineer", url: "https://b", telecommuting: true, country: "United States" }],
    });
    expect(titles(await workable.fetchCompany("acme", "Acme", f))).toEqual(["Frontend Engineer"]);
  });

  it("remotive", async () => {
    const f = stubFetch({
      jobs: [
        { title: "Frontend Engineer", company_name: null, url: "https://a", candidate_required_location: "USA" },
        { title: "UI Engineer", company_name: "Acme", url: "https://b", candidate_required_location: "USA" },
      ],
    });
    const jobs = await remotive.fetchAll(f);
    expect(jobs.map((j) => [j.title, j.company])).toEqual([
      ["Frontend Engineer", ""],
      ["UI Engineer", "Acme"],
    ]);
  });

  it("remoteok", async () => {
    const f = stubFetch([{ legal: "notice" }, null, { position: "Frontend Engineer", company: null, url: "https://a", location: "USA" }]);
    expect((await remoteok.fetchAll(f)).map((j) => j.title)).toEqual(["Frontend Engineer"]);
  });

  it("jsearch, which often has no employer name", async () => {
    const db = await testDb();
    const f = Object.assign(
      (async () =>
        new Response(
          JSON.stringify({
            data: {
              jobs: [
                { job_title: "Frontend Engineer", employer_name: null, job_apply_link: "https://a", job_is_remote: true, job_location: "United States" },
                { job_title: null, employer_name: "Acme", job_apply_link: "https://b" },
                { job_title: "UI Engineer", employer_name: "Acme", job_apply_link: "https://c", apply_options: [{ apply_link: null }] },
              ],
            },
          }),
        )) as unknown as typeof fetch,
      {},
    );
    const jobs = await createJsearch(db, { apiKey: "k", queries: [{ query: "frontend developer", remote: true }] }).fetchAll(f);
    expect(jobs.map((j) => [j.title, j.company])).toEqual([
      ["Frontend Engineer", ""],
      ["", "Acme"],
      ["UI Engineer", "Acme"],
    ]);
    expect(jobs[2].altApplyUrls).toEqual([]);
  });
});

describe("filterJobs", () => {
  it("drops jobs with no title", () => {
    const base = { source: "t", company: "Acme", locationText: "Remote - US", remote: true, description: "", applyUrl: "https://x", ats: "other" as const, postedAt: null };
    expect(filterJobs([{ ...base, title: "" }])).toEqual([]);
  });
});
