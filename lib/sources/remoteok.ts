import { htmlToText } from "@/lib/pipeline/normalize";
import { getJson, type BoardSource } from "./types";

type RemoteOkItem = {
  position?: string;
  company?: string;
  location?: string;
  description?: string;
  url?: string;
  apply_url?: string;
  epoch?: number;
};

export const remoteok: BoardSource = {
  name: "remoteok",
  async fetchAll(fetchFn) {
    const data = await getJson<RemoteOkItem[]>("https://remoteok.com/api", "remoteok", fetchFn);
    return (Array.isArray(data) ? data : [])
      .filter((j): j is RemoteOkItem & { position: string } => typeof j.position === "string")
      .map((j) => ({
        source: "remoteok",
        ats: "other" as const,
        company: (j.company ?? "").trim(),
        title: j.position,
        locationText: j.location?.trim() || "Remote",
        remote: true,
        description: htmlToText(j.description ?? ""),
        applyUrl: j.url ?? j.apply_url ?? "",
        postedAt: j.epoch ? j.epoch * 1000 : null,
      }));
  },
};
