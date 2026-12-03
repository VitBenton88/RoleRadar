import { describe, expect, it } from "vitest";
import { isGovJob } from "@/lib/gov";

const job = (sources: string[], applyUrl = "https://boards.greenhouse.io/acme/jobs/1") => ({ sources, applyUrl });

describe("isGovJob", () => {
  it.each([
    [job(["usajobs"]), true],
    [job(["jsearch/USAJOBS"]), true],
    [job(["jsearch/LinkedIn"], "https://www.miamidade.gov/jobs/123"), true],
    [job(["jsearch/Indeed"], "https://careers.army.mil/apply"), true],
    [job(["jsearch/web"], "https://www.governmentjobs.com/careers/broward/jobs/1"), true],
    [job(["jsearch/web"], "https://jobs.myflorida.com/job/123"), true],
    [job(["greenhouse"]), false],
    [job(["jsearch/web"], "https://www.govtech.com/jobs/1"), false],
    [job(["jsearch/web"], "not a url"), false],
  ])("%o → %s", (j, expected) => {
    expect(isGovJob(j)).toBe(expected);
  });
});
