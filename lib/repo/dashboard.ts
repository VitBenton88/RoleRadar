import { and, count, eq, gte, isNull, ne, notInArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { freshSince, postedOrSeen } from "@/lib/freshness";
import { jobs, scores } from "@/lib/db/schema";
import { COMPANY_CHECK_MINUTES, nextTick } from "@/lib/schedule";
import { workerStatus } from "./events";
import { listJobs, type JobRow } from "./jobs";
import { getProfile } from "./profile";
import { latestRuns } from "./runs";
import { getGovJobs, GOV_SOURCE } from "./settings";

export const TOP_MATCH_MIN = 75;

export type SourceHealth = { source: string; lastRunAt: number; ok: boolean; error: string | null };

export type Dashboard = {
  /** Fresh jobs you haven't acted on yet, opened (read, "seen") or not (unread, "new"), best match first. */
  newJobs: JobRow[];
  /** How many of newJobs you haven't opened. */
  unreadCount: number;
  topMatches: JobRow[];
  /** Jobs you queued to apply to, at any age. */
  queued: JobRow[];
  counts: { unscored: number; scoredToday: number };
  sourceHealth: SourceHealth[];
  needsResume: boolean;
  worker: { running: boolean; lastSeenAt: number | null; nextCompanyCheckAt: number };
};

export async function getDashboard(db: Db, now: number = Date.now()): Promise<Dashboard> {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const visible = and(ne(jobs.locClass, "reject"), notInArray(jobs.status, ["dismissed", "closed"]));

  const [newJobs, topMatches, queued, profile, runs, [unscored], [scoredToday], worker, govJobs] = await Promise.all([
    listJobs(db, { status: ["new", "seen"], postedSince: freshSince(now), limit: 100 }),
    listJobs(db, {
      minScore: TOP_MATCH_MIN,
      status: ["new", "seen"],
      postedSince: freshSince(now),
      limit: 10,
    }),
    listJobs(db, { status: "queued", limit: 50 }),
    getProfile(db),
    latestRuns(db),
    db
      .select({ n: count() })
      .from(jobs)
      .leftJoin(scores, eq(scores.jobId, jobs.id))
      .where(and(visible, isNull(scores.jobId), gte(postedOrSeen, freshSince(now)))),
    db.select({ n: count() }).from(scores).where(gte(scores.createdAt, startOfToday)),
    workerStatus(db, now),
    getGovJobs(db),
  ]);

  return {
    newJobs,
    unreadCount: newJobs.filter((j) => j.status === "new").length,
    topMatches,
    queued,
    counts: { unscored: unscored.n, scoredToday: scoredToday.n },
    sourceHealth: runs
      // USAJOBS while it's off, or a run from before it was turned on, says nothing about it now; don't flag it.
      .filter((r) => r.source !== GOV_SOURCE || (govJobs.enabled && r.startedAt >= (govJobs.since ?? 0)))
      .map((r) => ({ source: r.source, lastRunAt: r.startedAt, ok: r.ok, error: r.error }))
      .sort((a, b) => a.source.localeCompare(b.source)),
    needsResume: !profile?.resumeText,
    worker: { ...worker, nextCompanyCheckAt: nextTick(now, COMPANY_CHECK_MINUTES) },
  };
}
