import { getJson } from "./http";
import { items, joinLocations, str, toMs, type CompanySource } from "./types";

type WorkableJob = {
  title?: unknown;
  url?: unknown;
  telecommuting?: unknown;
  published_on?: unknown;
  city?: unknown;
  state?: unknown;
  country?: unknown;
  locations?: unknown;
};

type WorkableLocation = { city?: unknown; region?: unknown; country?: unknown; hidden?: unknown };

/** "City, Region, Country", skipping the blank parts. */
const place = (...parts: unknown[]) => parts.map(str).filter(Boolean).join(", ");

export const workable: CompanySource = {
  name: "workable",
  async fetchCompany(slug, companyName, fetchFn) {
    const url = `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}`;
    const data = await getJson<{ jobs?: unknown }>(url, slug, fetchFn);
    return items<WorkableJob>(data.jobs).map((j) => {
      const locs = items<WorkableLocation>(j.locations)
        .filter((l) => !l.hidden)
        .map((l) => place(l.city, l.region, l.country));
      return {
        source: "workable",
        ats: "workable" as const,
        company: companyName,
        title: str(j.title),
        locationText: joinLocations(locs.length ? locs : [place(j.city, j.state, j.country)]),
        remote: j.telecommuting === true,
        description: "",
        applyUrl: str(j.url),
        postedAt: toMs(j.published_on),
      };
    });
  },
};
