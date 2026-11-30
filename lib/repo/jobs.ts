import { and, asc, desc, eq, getTableColumns, gt, gte, inArray, like, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { jobs, scores, type Job, type JobStatus, type LocClass } from "@/lib/db/schema";
import { dedupeHash, type NormalizedJob } from "@/lib/pipeline/normalize";

export type JobWithScore = Job & {
  score: number | null;
  reasons: string[] | null;
  redFlags: string[] | null;
  salary: string | null;
};

export type ListJobsOptions = {
  status?: JobStatus | JobStatus[];
  since?: number;
  minScore?: number;
  locClass?: LocClass;
  q?: string;
  limit?: number;
};

type Incoming = NormalizedJob & { locClass: LocClass; companyId?: number | null };

/**
 * Insert new jobs; for jobs already seen (same dedupe hash) only merge the source list.
 * firstSeenAt and status are never touched on update, so a re-seen job is not "new" again.
 */
export async function upsertJobs(
  db: Db,
  incoming: Incoming[],
  now: number = Date.now(),
): Promise<{ inserted: number; updated: number }> {
  let inserted = 0;
  let updated = 0;
  for (const j of incoming) {
    const hash = dedupeHash(j);
    const [existing] = await db
      .select({ id: jobs.id, sources: jobs.sources })
      .from(jobs)
      .where(eq(jobs.dedupeHash, hash));
    if (existing) {
      updated++;
      if (!existing.sources.includes(j.source)) {
        await db
          .update(jobs)
          .set({ sources: [...existing.sources, j.source] })
          .where(eq(jobs.id, existing.id));
      }
      continue;
    }
    await db.insert(jobs).values({
      dedupeHash: hash,
      companyId: j.companyId ?? null,
      company: j.company.trim(),
      title: j.title.trim(),
      locationText: j.locationText.trim(),
      locClass: j.locClass,
      remote: j.remote,
      description: j.description,
      applyUrl: j.applyUrl,
      ats: j.ats,
      postedAt: j.postedAt,
      firstSeenAt: now,
      sources: [j.source],
    });
    inserted++;
  }
  return { inserted, updated };
}

const withScore = {
  score: scores.score,
  reasons: scores.reasons,
  redFlags: scores.redFlags,
  salary: scores.salary,
};

export async function listJobs(db: Db, opts: ListJobsOptions = {}): Promise<JobWithScore[]> {
  const where: SQL[] = [];
  if (opts.status) where.push(inArray(jobs.status, ([] as JobStatus[]).concat(opts.status)));
  if (opts.since !== undefined) where.push(gt(jobs.firstSeenAt, opts.since));
  if (opts.minScore !== undefined) where.push(gte(scores.score, opts.minScore));
  if (opts.locClass) where.push(eq(jobs.locClass, opts.locClass));
  for (const word of (opts.q ?? "").trim().split(/\s+/).filter(Boolean)) {
    const pattern = `%${word.replace(/[%_]/g, "")}%`;
    where.push(or(like(jobs.title, pattern), like(jobs.company, pattern))!);
  }
  const rows = await db
    .select({ ...getTableColumns(jobs), ...withScore })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(sql`${scores.score} IS NULL`, desc(scores.score), desc(jobs.firstSeenAt), asc(jobs.id))
    .limit(opts.limit ?? 500);
  return rows as JobWithScore[];
}

export async function getJob(db: Db, id: number): Promise<JobWithScore | null> {
  const [row] = await db
    .select({ ...getTableColumns(jobs), ...withScore })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(eq(jobs.id, id));
  return (row as JobWithScore | undefined) ?? null;
}

export async function setJobStatus(db: Db, id: number, status: JobStatus): Promise<boolean> {
  const res = await db.update(jobs).set({ status }).where(eq(jobs.id, id));
  return res.rowsAffected > 0;
}

