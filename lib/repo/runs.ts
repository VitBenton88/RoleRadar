import { desc } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { runs, type Run } from "@/lib/db/schema";

export type RunResult = { source: string; fetched: number; kept: number; errors: string[] };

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

/** Most recent run per source. */
export async function latestRuns(db: Db): Promise<Run[]> {
  const all = await db.select().from(runs).orderBy(desc(runs.startedAt), desc(runs.id)).limit(500);
  const seen = new Map<string, Run>();
  for (const r of all) if (!seen.has(r.source)) seen.set(r.source, r);
  return [...seen.values()];
}
