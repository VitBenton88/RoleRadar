import { and, asc, count, desc, eq, getTableColumns, gte, inArray, isNull, lt, ne, notInArray, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { jobs, scores, type Job, type LocClass } from "@/lib/db/schema";
import { freshSince, postedOrSeen } from "@/lib/freshness";
import { HIDDEN_STATUSES, NEW_LIST_STATUSES, type JobStatus, type PatchableStatus, type RestorableStatus } from "@/lib/statuses";
import { dedupeHash, excerpt, type ClassifiedJob } from "@/lib/pipeline/normalize";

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
  status?: JobStatus | readonly JobStatus[];
  minScore?: number;
  locClass?: LocClass;
  q?: string;
  limit?: number;
  /** Skip this many rows first (for paging). */
  offset?: number;
  /** Only jobs posted (or, when undated, first seen) at or after this time. */
  postedSince?: number;
  /** Best match first (the default), or most recently applied first (the Jobs page's Applied tab). */
  order?: "bestMatch" | "recentlyApplied";
};

type Incoming = ClassifiedJob & { companyId?: number | null };

function findByHash(db: Db, hash: string) {
  return db
    .select({
      id: jobs.id,
      sources: jobs.sources,
      status: jobs.status,
      companyId: jobs.companyId,
      closedByUser: jobs.closedByUser,
    })
    .from(jobs)
    .where(eq(jobs.dedupeHash, hash))
    .then(([row]) => row);
}

/**
 * A closed job comes back only when its own company's board lists it again. Aggregator feeds repeat stale
 * postings, so they never reopen one, and a posting you marked closed stays closed (dedupe is company + title +
 * location class, so a later repost with the same title stays hidden too, as dismissed ones do).
 */
function reopens(
  existing: { status: JobStatus; closedByUser: boolean; companyId: number | null },
  incoming: Incoming,
): boolean {
  return (
    existing.status === "closed" &&
    !existing.closedByUser &&
    incoming.companyId != null &&
    incoming.companyId === existing.companyId
  );
}

/**
 * Insert new jobs. For jobs already seen (same dedupe hash), merge the source list, link the company when its own
 * board lists a job an aggregator found first, and reopen a worker-closed job its board lists again.
 * firstSeenAt is never touched, and status only by a reopen, so a re-seen job is not "new" again.
 * Safe when several sources upsert the same job at once. Ingest reports `inserted`; `updated` is for tests.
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
    let existing = await findByHash(db, hash);
    if (!existing) {
      const [row] = await db
        .insert(jobs)
        .values({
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
        })
        .onConflictDoNothing({ target: jobs.dedupeHash })
        .returning({ id: jobs.id });
      if (row) {
        inserted++;
        continue;
      }
      // Another source running at the same time inserted it between our read and write: merge into theirs.
      existing = await findByHash(db, hash);
      if (!existing) continue;
    }
    updated++;
    const patch: Partial<Job> = {};
    if (!existing.sources.includes(j.source)) patch.sources = [...existing.sources, j.source];
    // An aggregator found it first; now its company's own board lists it, so it can retire and reopen with
    // that board, and gets the board's direct link.
    if (existing.companyId == null && j.companyId != null) {
      patch.companyId = j.companyId;
      patch.applyUrl = j.applyUrl;
    }
    if (Object.keys(patch).length) await db.update(jobs).set(patch).where(eq(jobs.id, existing.id));
    if (reopens(existing, j)) {
      // Reposted: back, but not new. Only if it's still worker-closed (you may have acted on it meanwhile).
      await db
        .update(jobs)
        .set({ status: "seen" })
        .where(and(eq(jobs.id, existing.id), eq(jobs.status, "closed"), eq(jobs.closedByUser, false)));
    }
  }
  return { inserted, updated };
}

const withScore = {
  score: scores.score,
  reasons: scores.reasons,
  redFlags: scores.redFlags,
  salary: scores.salary,
};

/** Lists are best match first unless asked otherwise: unscored last, then most recently found, with ties broken by id so the order is stable. */
const BEST_MATCH_FIRST = [sql`${scores.score} IS NULL`, desc(scores.score), desc(jobs.firstSeenAt), asc(jobs.id)];
/** Newest application first (never-applied last), then best match. */
const RECENTLY_APPLIED_FIRST = [sql`${jobs.appliedAt} IS NULL`, desc(jobs.appliedAt), ...BEST_MATCH_FIRST];

/** The WHERE conditions behind listJobs and countJobs (both join scores, for minScore). */
function jobFilters(opts: ListJobsOptions): SQL | undefined {
  const where: SQL[] = [];
  if (opts.status) where.push(inArray(jobs.status, typeof opts.status === "string" ? [opts.status] : [...opts.status]));
  if (opts.minScore !== undefined) where.push(gte(scores.score, opts.minScore));
  if (opts.postedSince !== undefined) where.push(gte(postedOrSeen, opts.postedSince));
  // Rejected jobs (e.g. the LLM ruled an "unknown" location ineligible) are hidden unless asked for.
  where.push(opts.locClass ? eq(jobs.locClass, opts.locClass) : ne(jobs.locClass, "reject"));
  for (const word of (opts.q ?? "").trim().split(/\s+/).filter(Boolean)) {
    const pattern = `%${word.replace(/[\\%_]/g, "\\$&")}%`; // "node_js" means a literal underscore
    const matches = (col: SQLWrapper) => sql`${col} LIKE ${pattern} ESCAPE '\\'`;
    where.push(or(matches(jobs.title), matches(jobs.company))!);
  }
  return where.length ? and(...where) : undefined;
}

export async function listJobs(db: Db, opts: ListJobsOptions = {}): Promise<JobRow[]> {
  const { description: _description, ...listColumns } = getTableColumns(jobs);
  const rows = await db
    .select({ ...listColumns, ...withScore })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(jobFilters(opts))
    .orderBy(...(opts.order === "recentlyApplied" ? RECENTLY_APPLIED_FIRST : BEST_MATCH_FIRST))
    .limit(opts.limit ?? 500)
    .offset(opts.offset ?? 0);
  return rows as JobRow[];
}

/** A job whose reply is unusable this many times (blocked, bad JSON) is left unscored for good. */
export const MAX_SCORE_FAILURES = 3;

/**
 * Jobs the scorer will still try: unscored (the query must left-join scores), fresh, not rejected, not hidden,
 * and not given up on. The scorer picks from these and the dashboard counts them, so the two always agree.
 */
export function awaitingScore(now: number): SQL | undefined {
  return and(
    isNull(scores.jobId),
    ne(jobs.locClass, "reject"),
    notInArray(jobs.status, [...HIDDEN_STATUSES]),
    lt(jobs.scoreFailures, MAX_SCORE_FAILURES),
    gte(postedOrSeen, freshSince(now)), // stale postings aren't worth the quota
  );
}

/** How many jobs listJobs would return with these filters, ignoring its limit and offset. */
export async function countJobs(db: Db, opts: ListJobsOptions = {}): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(jobFilters(opts));
  return row?.n ?? 0;
}

/** A job id from a URL segment, or null when it isn't a whole number. */
export function parseJobId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) ? id : null;
}

export async function getJob(db: Db, id: number): Promise<JobWithScore | null> {
  const [row] = await db
    .select({ ...getTableColumns(jobs), ...withScore })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(eq(jobs.id, id));
  return (row as JobWithScore | undefined) ?? null;
}

/**
 * What a list row lacks for its preview: the start of the description and the fit notes (null until scored).
 * Plain JSON, sent by GET /api/jobs/[id].
 */
export type JobPreview = {
  id: number;
  excerpt: string;
  truncated: boolean;
  reasons: string[] | null;
  redFlags: string[] | null;
};

export async function getJobPreview(db: Db, id: number): Promise<JobPreview | null> {
  const [row] = await db
    .select({ description: jobs.description, reasons: scores.reasons, redFlags: scores.redFlags })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(eq(jobs.id, id));
  if (!row) return null;
  const { text, truncated } = excerpt(row.description);
  return { id, excerpt: text, truncated, reasons: row.reasons, redFlags: row.redFlags };
}

/** Applied keeps the first date you marked it; any other status clears the date. */
export async function setJobStatus(db: Db, id: number, status: JobStatus, now: number = Date.now()): Promise<boolean> {
  const res = await db
    .update(jobs)
    .set(
      status === "applied"
        ? { status, appliedAt: sql`coalesce(${jobs.appliedAt}, ${now})`, closedByUser: false }
        : { status, appliedAt: null, closedByUser: false },
    )
    .where(eq(jobs.id, id));
  return res.rowsAffected > 0;
}

/**
 * Opening a job marks it read, but only while it is still `new`: the page that asked may be stale,
 * and an applied, queued or closed job must not be pulled back to seen (or lose its applied date).
 */
export async function markSeen(db: Db, id: number): Promise<"marked" | "unchanged" | "missing"> {
  const res = await db
    .update(jobs)
    .set({ status: "seen" })
    .where(and(eq(jobs.id, id), eq(jobs.status, "new")));
  if (res.rowsAffected > 0) return "marked";
  const [row] = await db.select({ id: jobs.id }).from(jobs).where(eq(jobs.id, id));
  return row ? "unchanged" : "missing";
}

/**
 * Undo: put a job back to an earlier status and applied date, but only if it is still `from`
 * (the status the undone action set). If the worker or another tab changed it since, nothing is overwritten.
 */
export async function restoreJobStatus(
  db: Db,
  id: number,
  to: { status: RestorableStatus; appliedAt: number | null },
  from: PatchableStatus,
): Promise<"restored" | "conflict" | "missing"> {
  // Undoing your own close: only if you closed it, so a later close by the worker is never overridden.
  const stillFrom = from === "closed" ? and(eq(jobs.status, from), eq(jobs.closedByUser, true)) : eq(jobs.status, from);
  const res = await db
    .update(jobs)
    .set({ status: to.status, appliedAt: to.appliedAt, closedByUser: false })
    .where(and(eq(jobs.id, id), stillFrom));
  if (res.rowsAffected > 0) return "restored";
  const [row] = await db.select({ id: jobs.id }).from(jobs).where(eq(jobs.id, id));
  return row ? "conflict" : "missing";
}

/** You marked the posting closed (it's dead even if a feed still lists it). Applied jobs can't be closed. */
export async function closeJob(db: Db, id: number): Promise<"closed" | "applied" | "missing"> {
  const res = await db
    .update(jobs)
    .set({ status: "closed", closedByUser: true, appliedAt: null })
    .where(and(eq(jobs.id, id), ne(jobs.status, "applied")));
  if (res.rowsAffected > 0) return "closed";
  const [row] = await db.select({ id: jobs.id }).from(jobs).where(eq(jobs.id, id));
  return row ? "applied" : "missing";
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
        inArray(jobs.status, [...NEW_LIST_STATUSES]),
        onBoard.length ? notInArray(jobs.dedupeHash, onBoard) : undefined,
      ),
    );
  return res.rowsAffected;
}
