import { and, count, desc, eq, gte, max, ne, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { events, jobs, runs, scores } from "@/lib/db/schema";
import { freshSince, postedOrSeen } from "@/lib/freshness";
import type { LiveSnapshot } from "@/lib/live-state";

/** Caps the payload; more new jobs than this at once doesn't happen in practice. */
const NEW_IDS_LIMIT = 500;

/**
 * SQLite's counter of commits made by *other* connections (here: the worker). Almost free to read,
 * so the stream polls this and only builds a snapshot when it moves.
 */
export async function dataVersion(db: Db): Promise<number> {
  const [row] = await db.all<{ data_version: number }>(sql`PRAGMA data_version`);
  return row.data_version;
}

export async function liveSnapshot(db: Db, now: number = Date.now()): Promise<LiveSnapshot> {
  const [[jobStats], [scoreStats], [lastEvent], [lastRun], newRows] = await Promise.all([
    db
      .select({
        n: count(),
        maxId: max(jobs.id),
        closed: sql<number>`coalesce(sum(${jobs.status} = 'closed'), 0)`,
      })
      .from(jobs),
    db.select({ n: count(), last: max(scores.createdAt) }).from(scores),
    db.select({ last: max(events.id) }).from(events),
    db.select({ last: max(runs.id) }).from(runs),
    db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.status, "new"), ne(jobs.locClass, "reject"), gte(postedOrSeen, freshSince(now))))
      // `+id` stops SQLite from walking every row in id order to skip the sort; it uses jobs_feed instead.
      .orderBy(desc(sql`+${jobs.id}`))
      .limit(NEW_IDS_LIMIT),
  ]);

  return {
    jobs: [jobStats.n, jobStats.maxId, jobStats.closed, scoreStats.n, scoreStats.last].join(":"),
    status: [lastEvent.last, lastRun.last].join(":"),
    newIds: newRows.map((r) => r.id),
  };
}
