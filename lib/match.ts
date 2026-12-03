import type { LocClass } from "@/lib/db/schema";
import type { JobStatus } from "@/lib/statuses";

/** Scores from here up mean "apply today" (the scoring prompt says the same). */
export const APPLY_TODAY_SCORE = 85;
export const FRESH_MATCH_MS = 24 * 60 * 60_000;

const ACTIONABLE: ReadonlySet<JobStatus> = new Set(["new", "seen", "queued"]);

/**
 * An apply-today match posted in the last 24 hours that you haven't applied to or dismissed.
 * Uses the posting date only: "first seen" would flag every old job a new source backfills.
 */
export function isFreshMatch(
  job: { score: number | null; status: JobStatus; postedAt: number | null },
  now: number,
): boolean {
  return (
    job.score !== null &&
    job.score >= APPLY_TODAY_SCORE &&
    job.postedAt !== null &&
    now - job.postedAt < FRESH_MATCH_MS &&
    ACTIONABLE.has(job.status)
  );
}

/** A fresh match in South Florida: the rarest, most valuable kind of job, worth doing first. */
export function isPriorityJob(
  job: { score: number | null; status: JobStatus; postedAt: number | null; locClass: LocClass },
  now: number,
): boolean {
  return job.locClass === "south_florida" && isFreshMatch(job, now);
}
