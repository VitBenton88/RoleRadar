import { getJson } from "./http";
import { items, joinLocations, str, toMs, type CompanySource } from "./types";

type AshbyJob = {
  title?: unknown;
  location?: unknown;
  /** `[{ location }]` */
  secondaryLocations?: unknown;
  isRemote?: unknown;
  isListed?: unknown;
  jobUrl?: unknown;
  publishedAt?: unknown;
  descriptionPlain?: unknown;
};

export const ashby: CompanySource = {
  name: "ashby",
  async fetchCompany(slug, companyName, fetchFn) {
    const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`;
    const data = await getJson<{ jobs?: unknown }>(url, slug, fetchFn);
    return items<AshbyJob>(data.jobs)
      .filter((j) => j.isListed !== false)
      .map((j) => ({
        source: "ashby",
        ats: "ashby" as const,
        company: companyName,
        title: str(j.title),
        locationText: joinLocations([j.location, ...items<{ location?: unknown }>(j.secondaryLocations).map((s) => s.location)]),
        remote: j.isRemote === true,
        description: str(j.descriptionPlain),
        applyUrl: str(j.jobUrl),
        postedAt: toMs(j.publishedAt),
      }));
  },
};
