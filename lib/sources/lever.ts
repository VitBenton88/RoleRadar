import { getJson, joinLocations, type CompanySource } from "./types";

type LeverPosting = {
  text: string;
  hostedUrl: string;
  createdAt?: number;
  workplaceType?: string;
  descriptionPlain?: string;
  categories?: { location?: string; allLocations?: string[] };
};

export const lever: CompanySource = {
  name: "lever",
  async fetchCompany(slug, companyName, fetchFn) {
    const url = `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
    const data = await getJson<LeverPosting[]>(url, slug, fetchFn);
    return (Array.isArray(data) ? data : []).map((p) => ({
      source: "lever",
      ats: "lever" as const,
      company: companyName,
      companySlug: slug,
      title: p.text,
      locationText: joinLocations(p.categories?.allLocations ?? [p.categories?.location]),
      remote: p.workplaceType === "remote",
      description: p.descriptionPlain ?? "",
      applyUrl: p.hostedUrl,
      postedAt: p.createdAt ?? null,
    }));
  },
};
