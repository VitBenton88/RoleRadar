import { getJson } from "./http";
import { items, joinLocations, obj, str, toMs, type CompanySource } from "./types";

type LeverPosting = {
  text?: unknown;
  hostedUrl?: unknown;
  /** Milliseconds. */
  createdAt?: unknown;
  workplaceType?: unknown;
  descriptionPlain?: unknown;
  /** `{ location, allLocations: string[] }` */
  categories?: unknown;
};

export const lever: CompanySource = {
  name: "lever",
  async fetchCompany(slug, companyName, fetchFn) {
    const url = `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
    const data = await getJson<unknown>(url, slug, fetchFn);
    return items<LeverPosting>(data).map((p) => {
      const categories = obj(p.categories);
      const all = categories.allLocations;
      return {
        source: "lever",
        ats: "lever" as const,
        company: companyName,
        title: str(p.text),
        locationText: joinLocations(Array.isArray(all) ? all : [categories.location]),
        remote: p.workplaceType === "remote",
        description: str(p.descriptionPlain),
        applyUrl: str(p.hostedUrl),
        postedAt: typeof p.createdAt === "number" ? toMs(p.createdAt) : null,
      };
    });
  },
};
