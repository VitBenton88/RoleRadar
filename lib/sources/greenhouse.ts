import { htmlToBlocks } from "@/lib/pipeline/normalize";
import { getJson } from "./http";
import { items, obj, str, toMs, type CompanySource } from "./types";

type GhJob = {
  title?: unknown;
  absolute_url?: unknown;
  /** `{ name }` */
  location?: unknown;
  content?: unknown;
  first_published?: unknown;
  updated_at?: unknown;
};

export const greenhouse: CompanySource = {
  name: "greenhouse",
  async fetchCompany(slug, companyName, fetchFn) {
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`;
    const data = await getJson<{ jobs?: unknown }>(url, slug, fetchFn);
    return items<GhJob>(data.jobs).map((j) => ({
      source: "greenhouse",
      ats: "greenhouse" as const,
      company: companyName,
      title: str(j.title),
      locationText: str(obj(j.location).name),
      remote: false,
      description: htmlToBlocks(str(j.content)),
      applyUrl: str(j.absolute_url),
      postedAt: toMs(j.first_published) ?? toMs(j.updated_at),
    }));
  },
};
