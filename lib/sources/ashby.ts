import { getJson, items, joinLocations, str, toMs, type CompanySource } from "./types";

type AshbyJob = {
  title?: string | null;
  location?: string;
  secondaryLocations?: { location?: string }[];
  isRemote?: boolean;
  isListed?: boolean;
  jobUrl?: string | null;
  publishedAt?: string;
  descriptionPlain?: string;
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
        companySlug: slug,
        title: str(j.title),
        locationText: joinLocations([j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)]),
        remote: j.isRemote === true,
        description: j.descriptionPlain ?? "",
        applyUrl: str(j.jobUrl),
        postedAt: toMs(j.publishedAt),
      }));
  },
};
