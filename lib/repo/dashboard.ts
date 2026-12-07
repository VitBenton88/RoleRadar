import { and, count, eq, gte, isNull, ne, notInArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { freshSince, postedOrSeen } from "@/lib/freshness";
import { pageWindow } from "@/lib/paging";
import { jobs, scores } from "@/lib/db/schema";
import { COMPANY_CHECK_MINUTES, nextTick } from "@/lib/schedule";
import { workerStatus } from "./events";
import { countJobs, listJobs, type JobRow } from "./jobs";
import { getProfile } from "./profile";
import { latestRuns } from "./runs";
import { getSourceSettings, type SourceSetting } from "./settings";

export const TOP_MATCH_MIN = 75;
/** The dashboard's Top matches list shows at most this many. */
const TOP_MATCHES_LIMIT = 10;
/** The New list shows this many jobs a page. */
export const NEW_PAGE_SIZE = 10;

export type SourceHealth = { source: string; lastRunAt: number; ok: boolean; error: string | null };

export type Dashboard = {
  /** One page of fresh jobs you haven't acted on yet, opened (read, "seen") or not (unread, "new"), best match first. */
  newJobs: JobRow[];
  /** How many jobs New holds across every page. */
  newTotal: number;
  /** How many of those you haven't opened. */
  unreadCount: number;
  /** The page newJobs is, from 1 (a page past the end becomes the last page). */
  newPage: number;
  /** At least 1, even when New is empty. */
  newPageCount: number;
  topMatches: JobRow[];
  /** Jobs you queued to apply to, at any age. */
  queued: JobRow[];
  counts: { unscored: number; scoredToday: number };
  sourceHealth: SourceHealth[];
  needsResume: boolean;
  worker: { running: boolean; lastSeenAt: number | null; nextCompanyCheckAt: number };
};

export async function getDashboard(
  db: Db,
  now: number = Date.now(),
  { newPage = 1 }: { newPage?: number } = {},
): Promise<Dashboard> {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const visible = and(ne(jobs.locClass, "reject"), notInArray(jobs.status, ["dismissed", "closed"]));
  const fresh = { postedSince: freshSince(now) };

  const [newTotal, unreadCount, topMatches, queued, profile, runs, [unscored], [scoredToday], worker, sourceSettings] = await Promise.all([
    countJobs(db, { ...fresh, status: ["new", "seen"] }),
    countJobs(db, { ...fresh, status: "new" }),
    listJobs(db, { ...fresh, minScore: TOP_MATCH_MIN, status: ["new", "seen"], limit: TOP_MATCHES_LIMIT }),
    listJobs(db, { status: "queued", limit: 50 }),
    getProfile(db),
    latestRuns(db),
    db
      .select({ n: count() })
      .from(jobs)
      .leftJoin(scores, eq(scores.jobId, jobs.id))
      .where(and(visible, isNull(scores.jobId), gte(postedOrSeen, fresh.postedSince))),
    db.select({ n: count() }).from(scores).where(gte(scores.createdAt, startOfToday)),
    workerStatus(db, now),
    getSourceSettings(db),
  ]);

  // The page depends on the total, so it's fetched after the counts.
  const { page, pageCount: newPageCount, offset } = pageWindow(newTotal, newPage, NEW_PAGE_SIZE);
  const newJobs = await listJobs(db, { ...fresh, status: ["new", "seen"], limit: NEW_PAGE_SIZE, offset });

  return {
    newJobs,
    newTotal,
    unreadCount,
    newPage: page,
    newPageCount,
    topMatches,
    queued,
    counts: { unscored: unscored.n, scoredToday: scoredToday.n },
    sourceHealth: runs
      // A source while it's off, or a run from before it was turned back on, says nothing about it now; don't flag it.
      // A run from a source without a switch always counts.
      .filter((r) => {
        const s = (sourceSettings as Record<string, SourceSetting | undefined>)[r.source];
        return !s || (s.enabled && r.startedAt >= (s.since ?? 0));
      })
      .map((r) => ({ source: r.source, lastRunAt: r.startedAt, ok: r.ok, error: r.error }))
      .sort((a, b) => a.source.localeCompare(b.source)),
    needsResume: !profile?.resumeText,
    worker: { ...worker, nextCompanyCheckAt: nextTick(now, COMPANY_CHECK_MINUTES) },
  };
}
