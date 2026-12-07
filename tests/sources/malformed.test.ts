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
    const f = stubFetch({
      data: {
        jobs: [
          { job_title: "Frontend Engineer", employer_name: null, job_apply_link: "https://a", job_is_remote: true, job_location: "United States" },
          { job_title: null, employer_name: "Acme", job_apply_link: "https://b" },
          { job_title: "UI Engineer", employer_name: "Acme", job_apply_link: "https://c", apply_options: [{ apply_link: null }] },
        ],
      },
    });
    const jobs = await createJsearch(db, { apiKey: "k", queries: [{ query: "frontend developer", remote: true }] }).fetchAll(f);
    expect(jobs.map((j) => [j.title, j.company])).toEqual([
      ["Frontend Engineer", ""],
      ["", "Acme"],
      ["UI Engineer", "Acme"],
    ]);
    expect(jobs[2].altApplyUrls).toEqual([]);
  });
});

/** A field of the wrong type (a number for a location, a string for a list) is read as missing, not thrown on. */
describe("sources read wrongly typed fields as missing", () => {
  const allStrings = (jobs: { title: string; locationText: unknown; description: unknown; company: unknown }[]) => {
    for (const j of jobs) {
      expect(typeof j.locationText).toBe("string");
      expect(typeof j.description).toBe("string");
      expect(typeof j.company).toBe("string");
    }
    return jobs.map((j) => j.title);
  };

  it("greenhouse", async () => {
    const f = stubFetch({ jobs: [{ title: "Frontend Engineer", absolute_url: "https://a", location: { name: 5 }, content: 7, first_published: 9 }] });
    expect(allStrings(await greenhouse.fetchCompany("acme", "Acme", f))).toEqual(["Frontend Engineer"]);
  });

  it("lever", async () => {
    const f = stubFetch([{ text: "UI Engineer", hostedUrl: "https://a", descriptionPlain: 5, categories: { allLocations: "US" }, createdAt: "soon" }]);
    const jobs = await lever.fetchCompany("acme", "Acme", f);
    expect(allStrings(jobs)).toEqual(["UI Engineer"]);
    expect(jobs[0].postedAt).toBeNull();
  });

  it("ashby", async () => {
    const f = stubFetch({ jobs: [{ title: "Frontend Engineer", jobUrl: "https://a", location: 5, secondaryLocations: "US", descriptionPlain: {} }] });
    expect(allStrings(await ashby.fetchCompany("acme", "Acme", f))).toEqual(["Frontend Engineer"]);
  });

  it("workable", async () => {
    const f = stubFetch({ jobs: [{ title: "Frontend Engineer", url: "https://a", locations: "US", city: 5 }] });
    expect(allStrings(await workable.fetchCompany("acme", "Acme", f))).toEqual(["Frontend Engineer"]);
  });

  it("remotive", async () => {
    const f = stubFetch({ jobs: [{ title: "Frontend Engineer", url: "https://a", candidate_required_location: 5, description: {} }] });
    expect(allStrings(await remotive.fetchAll(f))).toEqual(["Frontend Engineer"]);
  });

  it("remoteok", async () => {
    const f = stubFetch([{ position: "Frontend Engineer", url: "https://a", location: 5, description: [], epoch: "today" }]);
    const jobs = await remoteok.fetchAll(f);
    expect(allStrings(jobs)).toEqual(["Frontend Engineer"]);
    expect(jobs[0].postedAt).toBeNull();
  });

  it("jsearch", async () => {
    const db = await testDb();
    const f = stubFetch({
      data: { jobs: [{ job_title: "Frontend Engineer", job_apply_link: "https://a", job_location: 5, job_city: 6, job_description: 7, job_publisher: 8 }] },
    });
    const jobs = await createJsearch(db, { apiKey: "k", queries: [{ query: "frontend developer" }] }).fetchAll(f);
    expect(allStrings(jobs)).toEqual(["Frontend Engineer"]);
    expect(jobs[0].source).toBe("jsearch/web");
  });
});
