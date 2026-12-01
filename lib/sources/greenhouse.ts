import { htmlToBlocks } from "@/lib/pipeline/normalize";
import { getJson, items, str, toMs, type CompanySource } from "./types";

type GhJob = {
  title?: string | null;
  absolute_url?: string | null;
  location?: { name?: string };
  content?: string;
  first_published?: string;
  updated_at?: string;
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
      companySlug: slug,
      title: str(j.title),
      locationText: j.location?.name ?? "",
      remote: false,
      description: htmlToBlocks(j.content ?? ""),
      applyUrl: str(j.absolute_url),
      postedAt: toMs(j.first_published ?? j.updated_at),
    }));
  },
};
