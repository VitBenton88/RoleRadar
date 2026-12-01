import { htmlToBlocks } from "@/lib/pipeline/normalize";
import { getJson, items, str, toMs, type BoardSource } from "./types";

type RemotiveJob = {
  url?: string | null;
  title?: string | null;
  company_name?: string | null;
  candidate_required_location?: string;
  publication_date?: string;
  description?: string;
};

export const remotive: BoardSource = {
  name: "remotive",
  async fetchAll(fetchFn) {
    const data = await getJson<{ jobs?: unknown }>(
      "https://remotive.com/api/remote-jobs?category=software-dev",
      "remotive",
      fetchFn,
    );
    return items<RemotiveJob>(data.jobs).map((j) => ({
      source: "remotive",
      ats: "other" as const,
      company: str(j.company_name),
      title: str(j.title),
      locationText: j.candidate_required_location?.trim() || "Remote",
      remote: true,
      description: htmlToBlocks(j.description ?? ""),
      applyUrl: str(j.url),
      postedAt: toMs(j.publication_date),
    }));
  },
};
