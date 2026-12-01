import { htmlToBlocks } from "@/lib/pipeline/normalize";
import { getJson, items, str, type BoardSource } from "./types";

type RemoteOkItem = {
  position?: string;
  company?: string | null;
  location?: string;
  description?: string;
  url?: string | null;
  apply_url?: string | null;
  epoch?: number;
};

export const remoteok: BoardSource = {
  name: "remoteok",
  async fetchAll(fetchFn) {
    const data = await getJson<unknown>("https://remoteok.com/api", "remoteok", fetchFn);
    return items<RemoteOkItem>(data)
      .filter((j): j is RemoteOkItem & { position: string } => typeof j.position === "string")
      .map((j) => ({
        source: "remoteok",
        ats: "other" as const,
        company: str(j.company),
        title: j.position,
        locationText: j.location?.trim() || "Remote",
        remote: true,
        description: htmlToBlocks(j.description ?? ""),
        applyUrl: str(j.url) || str(j.apply_url),
        postedAt: j.epoch ? j.epoch * 1000 : null,
      }));
  },
};
