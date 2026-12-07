import type { Db } from "@/lib/db/client";
import type { ClassifiedJob } from "@/lib/pipeline/normalize";
import { listJobs } from "@/lib/repo/jobs";

/** A remote-US frontend job from Acme's Greenhouse board; override any field. */
export function makeJob(over: Partial<ClassifiedJob> = {}): ClassifiedJob {
  return {
    source: "greenhouse",
    company: "Acme",
    title: "Frontend Engineer",
    locationText: "Remote - US",
    remote: true,
    description: "Build UIs",
    applyUrl: "https://boards.greenhouse.io/acme/jobs/1",
    ats: "greenhouse",
    postedAt: 1000,
    locClass: "remote_us",
    ...over,
  };
}

/** Every listed job's id, by title (rejected jobs aren't listed). */
export async function idsByTitle(db: Db): Promise<Record<string, number>> {
  return Object.fromEntries((await listJobs(db, {})).map((j) => [j.title, j.id]));
}

/** A row for the scores table: a score with no reasons or red flags. */
export const scoreRow = (jobId: number, score: number, createdAt = 0) => ({
  jobId,
  score,
  reasons: [],
  redFlags: [],
  model: "t",
  createdAt,
});
