import { htmlToBlocks } from "@/lib/pipeline/normalize";
import { getJson } from "./http";
import { fromUnixSeconds, items, str, type BoardSource } from "./types";

type RemoteOkItem = {
  position?: unknown;
  company?: unknown;
  location?: unknown;
  description?: unknown;
  url?: unknown;
  apply_url?: unknown;
  epoch?: unknown;
};

export const remoteok: BoardSource = {
  name: "remoteok",
  async fetchAll(fetchFn) {
    const data = await getJson<unknown>("https://remoteok.com/api", "remoteok", fetchFn);
    return (
      items<RemoteOkItem>(data)
        // The first entry is a legal notice, not a job: it has no position.
        .filter((j) => typeof j.position === "string")
        .map((j) => ({
          source: "remoteok",
          ats: "other" as const,
          company: str(j.company),
          title: str(j.position),
          locationText: str(j.location) || "Remote",
          remote: true,
          description: htmlToBlocks(str(j.description)),
          applyUrl: str(j.url) || str(j.apply_url),
          postedAt: fromUnixSeconds(j.epoch),
        }))
    );
  },
};
