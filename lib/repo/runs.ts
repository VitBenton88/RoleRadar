import { and, eq, lt, max } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { runs, type Run } from "@/lib/db/schema";
import { DAY_MS } from "@/lib/freshness";

export type RunResult = {
  source: string;
  fetched: number;
  kept: number;
  /** Jobs seen for the first time this run. */
  inserted: number;
  /** Jobs closed because they vanished from their company's board. */
  closed: number;
  errors: string[];
  /** Company-board sources: how many companies were checked. */
  companies?: number;
  /** Companies newly added to the watchlist from this run's apply links. */
  discovered?: string[];
  /** Extra facts to show in the activity log. */
  notes?: string[];
};

const MAX_ERROR = 2000;

export async function recordRun(db: Db, result: RunResult, startedAt: number, finishedAt: number): Promise<void> {
  await db.insert(runs).values({
    source: result.source,
    startedAt,
    finishedAt,
    ok: result.errors.length === 0,
    fetched: result.fetched,
    kept: result.kept,
    error: result.errors.length ? result.errors.join("\n").slice(0, MAX_ERROR) : null,
  });
}

/** Runs older than this are deleted by the worker's nightly prune. */
export const RUN_RETENTION_DAYS = 30;

/** Most recent run per source, however many runs other sources have logged since. */
export async function latestRuns(db: Db): Promise<Run[]> {
  const latest = db
    .select({ source: runs.source, at: max(runs.startedAt).as("at") })
    .from(runs)
    .groupBy(runs.source)
    .as("latest");
  const rows = await db
    .select({ run: runs })
    .from(runs)
    .innerJoin(latest, and(eq(runs.source, latest.source), eq(runs.startedAt, latest.at)));
  const bySource = new Map<string, Run>();
  for (const { run } of rows) {
    // Two runs of a source can share a start time: keep the later one (higher id).
    const kept = bySource.get(run.source);
    if (!kept || kept.id < run.id) bySource.set(run.source, run);
  }
  return [...bySource.values()];
}

export async function pruneRuns(db: Db, now: number = Date.now()): Promise<number> {
  const res = await db.delete(runs).where(lt(runs.startedAt, now - RUN_RETENTION_DAYS * DAY_MS));
  return res.rowsAffected;
}
