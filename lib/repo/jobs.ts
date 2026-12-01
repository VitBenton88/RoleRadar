import { and, asc, desc, eq, getTableColumns, gt, gte, inArray, ne, notInArray, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { jobs, scores, type Job, type JobStatus, type LocClass } from "@/lib/db/schema";
import { postedOrSeen } from "@/lib/freshness";
import { dedupeHash, type NormalizedJob } from "@/lib/pipeline/normalize";

export type JobWithScore = Job & {
  score: number | null;
  reasons: string[] | null;
  redFlags: string[] | null;
  salary: string | null;
};

/** What listJobs returns: everything but the description, which only the job page shows (~4.5 KB a job). */
export type JobRow = Omit<JobWithScore, "description">;

/** A job without its heavy fields, safe to send to client components. */
export type JobListItem = Omit<JobRow, "dedupeHash" | "reasons" | "redFlags">;

export function toListItems(jobs: JobRow[]): JobListItem[] {
  return jobs.map(({ dedupeHash, reasons, redFlags, ...rest }) => rest);
}

export type ListJobsOptions = {
  status?: JobStatus | JobStatus[];
  since?: number;
  minScore?: number;
  locClass?: LocClass;
  q?: string;
  limit?: number;
  /** Only jobs posted (or, when undated, first seen) at or after this time. */
  postedSince?: number;
  /** score (default): best match first. newest: most recently posted first. */
  sort?: JobSort;
};

export type JobSort = "score" | "newest" | "applied";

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
      .select({ id: jobs.id, sources: jobs.sources, status: jobs.status })
      .from(jobs)
      .where(eq(jobs.dedupeHash, hash));
    if (existing) {
      updated++;
      const patch: Partial<Job> = {};
      if (!existing.sources.includes(j.source)) patch.sources = [...existing.sources, j.source];
      if (existing.status === "closed") patch.status = "seen"; // reposted: back, but not new
      if (Object.keys(patch).length) await db.update(jobs).set(patch).where(eq(jobs.id, existing.id));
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

export async function listJobs(db: Db, opts: ListJobsOptions = {}): Promise<JobRow[]> {
  const where: SQL[] = [];
  if (opts.status) where.push(inArray(jobs.status, ([] as JobStatus[]).concat(opts.status)));
  if (opts.since !== undefined) where.push(gt(jobs.firstSeenAt, opts.since));
  if (opts.minScore !== undefined) where.push(gte(scores.score, opts.minScore));
  if (opts.postedSince !== undefined) where.push(gte(postedOrSeen, opts.postedSince));
  // Rejected jobs (e.g. the LLM ruled an "unknown" location ineligible) are hidden unless asked for.
  where.push(opts.locClass ? eq(jobs.locClass, opts.locClass) : ne(jobs.locClass, "reject"));
  for (const word of (opts.q ?? "").trim().split(/\s+/).filter(Boolean)) {
    const pattern = `%${word.replace(/[\\%_]/g, "\\$&")}%`; // "node_js" means a literal underscore
    const matches = (col: SQLWrapper) => sql`${col} LIKE ${pattern} ESCAPE '\\'`;
    where.push(or(matches(jobs.title), matches(jobs.company))!);
  }
  const { description: _description, ...listColumns } = getTableColumns(jobs);
  const rows = await db
    .select({ ...listColumns, ...withScore })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(
      ...(opts.sort === "newest"
        ? [desc(postedOrSeen), asc(jobs.id)]
        : opts.sort === "applied"
          ? [desc(jobs.appliedAt), asc(jobs.id)]
          : [sql`${scores.score} IS NULL`, desc(scores.score), desc(jobs.firstSeenAt), asc(jobs.id)]),
    )
    .limit(opts.limit ?? 500);
  return rows as JobRow[];
}

export async function getJob(db: Db, id: number): Promise<JobWithScore | null> {
  const [row] = await db
    .select({ ...getTableColumns(jobs), ...withScore })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(eq(jobs.id, id));
  return (row as JobWithScore | undefined) ?? null;
}

/** Applied keeps the first date you marked it; any other status clears the date. */
export async function setJobStatus(db: Db, id: number, status: JobStatus, now: number = Date.now()): Promise<boolean> {
  const res = await db
    .update(jobs)
    .set(status === "applied" ? { status, appliedAt: sql`coalesce(${jobs.appliedAt}, ${now})` } : { status, appliedAt: null })
    .where(eq(jobs.id, id));
  return res.rowsAffected > 0;
}


/**
 * After a successful, non-empty poll of a company's board, close its open jobs (new/seen)
 * that weren't on the board. Queued/applied/dismissed jobs are left alone.
 */
export async function closeMissingJobs(db: Db, companyId: number, onBoard: string[]): Promise<number> {
  const res = await db
    .update(jobs)
    .set({ status: "closed" })
    .where(
      and(
        eq(jobs.companyId, companyId),
        inArray(jobs.status, ["new", "seen"]),
        onBoard.length ? notInArray(jobs.dedupeHash, onBoard) : undefined,
      ),
    );
  return res.rowsAffected;
}

export const PATCHABLE_STATUSES = ["seen", "dismissed", "queued", "applied"] as const;
export type PatchableStatus = (typeof PATCHABLE_STATUSES)[number];

export function isPatchableStatus(v: unknown): v is PatchableStatus {
  return typeof v === "string" && (PATCHABLE_STATUSES as readonly string[]).includes(v);
}
