import { describe, expect, it } from "vitest";
import { discoverCompanies, parseAtsUrl } from "@/lib/pipeline/discovery";
import { listCompanies, seedCompanies } from "@/lib/repo/companies";
import { testDb } from "../helpers/db";

describe("parseAtsUrl", () => {
  it.each([
    ["https://boards.greenhouse.io/acme/jobs/123", { ats: "greenhouse", slug: "acme" }],
    ["https://job-boards.greenhouse.io/acme/jobs/123?gh_src=x", { ats: "greenhouse", slug: "acme" }],
    ["https://boards.greenhouse.io/embed/job_app?for=acme&token=123", { ats: "greenhouse", slug: "acme" }],
    ["https://jobs.lever.co/acme/2a55d6c9-c564", { ats: "lever", slug: "acme" }],
    ["https://jobs.ashbyhq.com/acme/d3bc1ced/application", { ats: "ashby", slug: "acme" }],
    ["https://apply.workable.com/acme/j/81B46579FE/", { ats: "workable", slug: "acme" }],
    ["https://apply.workable.com/j/81B46579FE", null],
    ["https://www.linkedin.com/jobs/view/123", null],
    ["https://acme.wd5.myworkdayjobs.com/en-US/careers/job/1", null],
    ["not a url", null],
  ])("%s", (url, expected) => expect(parseAtsUrl(url)).toEqual(expected));
});

describe("discoverCompanies", () => {
  it("adds new companies from apply links and skips ones already watched", async () => {
    const db = await testDb();
    await seedCompanies(db, [{ name: "Known", ats: "lever", slug: "known" }]);
    const added = await discoverCompanies(
      db,
      [
        { company: "Acme Inc", applyUrl: "https://jobs.ashbyhq.com/acme/1" },
        { company: "Acme Inc", applyUrl: "https://jobs.ashbyhq.com/acme/2" },
        { company: "Known", applyUrl: "https://jobs.lever.co/known/9" },
        { company: "Big Corp", applyUrl: "https://bigcorp.wd1.myworkdayjobs.com/x" },
      ],
      "jsearch",
    );
    expect(added).toEqual(["Acme Inc"]);
    const acme = (await listCompanies(db)).find((c) => c.slug === "acme");
    expect(acme).toMatchObject({ ats: "ashby", discoveredVia: "jsearch", status: "active" });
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
