import type { LocClass } from "@/lib/db/schema";
import { ACTIVE_STATUSES, type JobStatus } from "@/lib/statuses";
import { DAY_MS } from "@/lib/time";

/** Scores from here up mean "apply today" (the scoring prompt says the same). */
export const APPLY_TODAY_SCORE = 85;
/** A "fresh match" was posted within this long. Separate from FRESH_DAYS, the 14 days a job stays in the lists at all. */
export const FRESH_MATCH_MS = DAY_MS;

const ACTIVE: ReadonlySet<JobStatus> = new Set(ACTIVE_STATUSES);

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
    ACTIVE.has(job.status)
  );
}

/** A fresh match in South Florida: the rarest, most valuable kind of job, worth doing first. */
export function isPriorityJob(
  job: { score: number | null; status: JobStatus; postedAt: number | null; locClass: LocClass },
  now: number,
): boolean {
  return job.locClass === "south_florida" && isFreshMatch(job, now);
}
