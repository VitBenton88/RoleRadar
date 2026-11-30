import { getJson, joinLocations, toMs, type CompanySource } from "./types";

type WorkableJob = {
  title: string;
  url: string;
  telecommuting?: boolean;
  published_on?: string;
  city?: string;
  state?: string;
  country?: string;
  locations?: { city?: string; region?: string; country?: string; hidden?: boolean }[];
};

const place = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(", ");

export const workable: CompanySource = {
  name: "workable",
  async fetchCompany(slug, companyName, fetchFn) {
    const url = `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}`;
    const data = await getJson<{ jobs?: WorkableJob[] }>(url, slug, fetchFn);
    return (data.jobs ?? []).map((j) => {
      const locs = (j.locations ?? []).filter((l) => !l.hidden).map((l) => place(l.city, l.region, l.country));
      return {
        source: "workable",
        ats: "workable" as const,
        company: companyName,
        companySlug: slug,
        title: j.title,
        locationText: joinLocations(locs.length ? locs : [place(j.city, j.state, j.country)]),
        remote: j.telecommuting === true,
        description: "",
        applyUrl: j.url,
        postedAt: toMs(j.published_on),
      };
    });
  },
};
