import { and, count, eq, gte, isNull, ne, notInArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { FRESH_DAYS, freshSince, postedOrSeen } from "@/lib/freshness";
import { jobs, scores } from "@/lib/db/schema";
import { COMPANY_CHECK_MINUTES, nextTick } from "@/lib/schedule";
import { workerStatus } from "./events";
import { listJobs, type JobWithScore } from "./jobs";
import { getProfile } from "./profile";
import { latestRuns } from "./runs";
import { getSetting, setSetting } from "./settings";

export const TOP_MATCH_MIN = 75;
/** Top matches only shows postings this fresh; older ones are still on the Jobs page. */
export const TOP_MATCH_MAX_AGE_DAYS = FRESH_DAYS;

export type SourceHealth = { source: string; lastRunAt: number; ok: boolean; error: string | null };

export type Dashboard = {
  newSinceVisit: JobWithScore[];
  topMatches: JobWithScore[];
  /** Jobs you queued to apply to, at any age. */
  queued: JobWithScore[];
  counts: { new: number; unscored: number; scoredToday: number };
  sourceHealth: SourceHealth[];
  needsResume: boolean;
  lastVisitAt: number | null;
  worker: { running: boolean; lastSeenAt: number | null; nextCompanyCheckAt: number };
};

export async function getDashboard(db: Db, now: number = Date.now()): Promise<Dashboard> {
  const lastVisitRaw = await getSetting(db, "lastVisitAt");
  const lastVisitAt = lastVisitRaw ? Number(lastVisitRaw) : null;
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const visible = and(ne(jobs.locClass, "reject"), notInArray(jobs.status, ["dismissed", "closed"]));

  const [newSinceVisit, topMatches, queued, profile, runs, [newCount], [unscored], [scoredToday], worker] = await Promise.all([
    listJobs(db, { since: lastVisitAt ?? undefined, status: ["new", "seen", "applied"], limit: 100 }),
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
    newSinceVisit,
    topMatches,
    queued,
    counts: { new: newCount.n, unscored: unscored.n, scoredToday: scoredToday.n },
    sourceHealth: runs
      .map((r) => ({ source: r.source, lastRunAt: r.startedAt, ok: r.ok, error: r.error }))
      .sort((a, b) => a.source.localeCompare(b.source)),
    needsResume: !profile?.resumeText,
    lastVisitAt,
    worker: { ...worker, nextCompanyCheckAt: nextTick(now, COMPANY_CHECK_MINUTES) },
  };
}

/**
 * Record a dashboard visit as of when the page was rendered (not when it was left),
 * so jobs ingested while the page was open still count as new next time.
 */
export async function markVisited(db: Db, renderedAt: unknown, now: number = Date.now()): Promise<number> {
  const at = typeof renderedAt === "number" && Number.isFinite(renderedAt) ? Math.min(renderedAt, now) : now;
  await setSetting(db, "lastVisitAt", String(at));
  return at;
}
