import { htmlToBlocks } from "@/lib/pipeline/normalize";
import { getJson } from "./http";
import { items, str, toMs, type BoardSource } from "./types";

type RemotiveJob = {
  url?: unknown;
  title?: unknown;
  company_name?: unknown;
  candidate_required_location?: unknown;
  publication_date?: unknown;
  description?: unknown;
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
      locationText: str(j.candidate_required_location) || "Remote",
      remote: true,
      description: htmlToBlocks(str(j.description)),
      applyUrl: str(j.url),
      postedAt: toMs(j.publication_date),
    }));
  },
};
