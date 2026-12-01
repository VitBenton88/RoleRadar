import { and, count, eq, gte, isNull, ne, notInArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { FRESH_DAYS, freshSince, postedOrSeen } from "@/lib/freshness";
import { jobs, scores } from "@/lib/db/schema";
import { COMPANY_CHECK_MINUTES, nextTick } from "@/lib/schedule";
import { workerStatus } from "./events";
import { listJobs, type JobWithScore } from "./jobs";
import { getProfile } from "./profile";
import { latestRuns } from "./runs";

export const TOP_MATCH_MIN = 75;
/** Top matches only shows postings this fresh; older ones are still on the Jobs page. */
export const TOP_MATCH_MAX_AGE_DAYS = FRESH_DAYS;

export type SourceHealth = { source: string; lastRunAt: number; ok: boolean; error: string | null };

export type Dashboard = {
  /** Fresh jobs you haven't opened or acted on yet (status "new"), newest first. */
  newJobs: JobWithScore[];
  topMatches: JobWithScore[];
  /** Jobs you queued to apply to, at any age. */
  queued: JobWithScore[];
  counts: { new: number; unscored: number; scoredToday: number };
  sourceHealth: SourceHealth[];
  needsResume: boolean;
  worker: { running: boolean; lastSeenAt: number | null; nextCompanyCheckAt: number };
};

export async function getDashboard(db: Db, now: number = Date.now()): Promise<Dashboard> {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const visible = and(ne(jobs.locClass, "reject"), notInArray(jobs.status, ["dismissed", "closed"]));

  const [newJobs, topMatches, queued, profile, runs, [newCount], [unscored], [scoredToday], worker] = await Promise.all([
    listJobs(db, { status: "new", postedSince: freshSince(now), sort: "newest", limit: 100 }),
    listJobs(db, {
      minScore: TOP_MATCH_MIN,
      status: ["new", "seen"],
      postedSince: freshSince(now),
      limit: 10,
    }),
    listJobs(db, { status: "queued", limit: 50 }),
    getProfile(db),
    latestRuns(db),
    db.select({ n: count() }).from(jobs).where(and(visible, eq(jobs.status, "new"))),
    db
      .select({ n: count() })
      .from(jobs)
      .leftJoin(scores, eq(scores.jobId, jobs.id))
      .where(and(visible, isNull(scores.jobId), gte(postedOrSeen, freshSince(now)))),
    db.select({ n: count() }).from(scores).where(gte(scores.createdAt, startOfToday)),
    workerStatus(db, now),
  ]);

  return {
    newJobs,
    topMatches,
    queued,
    counts: { new: newCount.n, unscored: unscored.n, scoredToday: scoredToday.n },
    sourceHealth: runs
      .map((r) => ({ source: r.source, lastRunAt: r.startedAt, ok: r.ok, error: r.error }))
      .sort((a, b) => a.source.localeCompare(b.source)),
    needsResume: !profile?.resumeText,
    worker: { ...worker, nextCompanyCheckAt: nextTick(now, COMPANY_CHECK_MINUTES) },
  };
}
