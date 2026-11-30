import { htmlToText } from "@/lib/pipeline/normalize";
import { getJson, toMs, type BoardSource } from "./types";

type RemotiveJob = {
  url: string;
  title: string;
  company_name: string;
  candidate_required_location?: string;
  publication_date?: string;
  description?: string;
};

export const remotive: BoardSource = {
  name: "remotive",
  async fetchAll(fetchFn) {
    const data = await getJson<{ jobs?: RemotiveJob[] }>(
      "https://remotive.com/api/remote-jobs?category=software-dev",
      "remotive",
      fetchFn,
    );
    return (data.jobs ?? []).map((j) => ({
      source: "remotive",
      ats: "other" as const,
      company: j.company_name.trim(),
      title: j.title,
      locationText: j.candidate_required_location?.trim() || "Remote",
      remote: true,
      description: htmlToText(j.description ?? ""),
      applyUrl: j.url,
      postedAt: toMs(j.publication_date),
    }));
  },
};
