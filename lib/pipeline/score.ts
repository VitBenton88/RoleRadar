import { and, desc, eq, gte, isNull, lt, ne, notInArray, sql } from "drizzle-orm";
import { errorMessage } from "@/lib/errors";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { jobs, scores } from "@/lib/db/schema";
import { freshSince, postedOrSeen } from "@/lib/freshness";
import { getLlm, type Llm } from "@/lib/llm";
import { isDailyQuota } from "@/lib/llm/fallback";
import { buildScorePrompt, fitScoreSchema } from "@/lib/llm/prompts";
import { getProfile } from "@/lib/repo/profile";

export type ScoreResult = {
  scored: number;
  /**
   * busy: another pass is running. rate_limited (429) / unavailable (503, model overloaded) / daily_quota
   * (every model is out of today's free quota): the batch stopped early and the rest are retried next cycle.
   */
  skipped: "no_resume" | "no_llm" | "busy" | "rate_limited" | "unavailable" | "daily_quota" | null;
  failed: number;
};

const RATE_LIMIT_RE = /\b429\b|RESOURCE_EXHAUSTED|rate limit|quota/i;
const UNAVAILABLE_RE = /\b503\b|UNAVAILABLE|high demand|overloaded/i;
/** Errors that would fail the rest of the batch too: stop and retry next cycle. */
function batchStop(err: unknown): ScoreResult["skipped"] {
  if (isDailyQuota(err)) return "daily_quota";
  if (RATE_LIMIT_RE.test(errorMessage(err))) return "rate_limited";
  if (UNAVAILABLE_RE.test(errorMessage(err))) return "unavailable";
  return null;
}

export type ScoreOptions = { limit?: number; now?: number; onError?: (jobId: number, err: unknown) => void };

/** A job whose reply is unusable this many times (blocked, bad JSON) is left unscored for good. */
export const MAX_SCORE_FAILURES = 3;
/** How many jobs one scoring pass takes on, unless told otherwise. */
const BATCH_SIZE = 25;

// Overlapping cron ticks each call scorePending; only one pass may run at a time.
let running = false;

const fitReplySchema = z.object({
  score: z.number().transform((n) => Math.min(100, Math.max(0, Math.round(n)))),
  reasons: z.array(z.string()).transform((r) => r.slice(0, 3)),
  redFlags: z.array(z.string()),
  salary: z.string().nullable(),
  locClass: z.enum(["remote_us", "south_florida", "reject"]).optional(),
});

/**
 * Score jobs posted in the last FRESH_DAYS that have no score yet, freshest first. A failure writes no score, so the job
 * is retried next cycle; rate limits and quota retry indefinitely, other failures up to MAX_SCORE_FAILURES times.
 */
export async function scorePending(
  db: Db,
  llm: Llm | null = getLlm(),
  opts: ScoreOptions = {},
): Promise<ScoreResult> {
  if (running) return { scored: 0, skipped: "busy", failed: 0 };
  running = true;
  try {
    return await scoreBatch(db, llm, opts);
  } finally {
    running = false;
  }
}

async function scoreBatch(
  db: Db,
  llm: Llm | null,
  opts: ScoreOptions,
): Promise<ScoreResult> {
  const profile = await getProfile(db);
  if (!profile?.resumeText) return { scored: 0, skipped: "no_resume", failed: 0 };
  if (!llm) return { scored: 0, skipped: "no_llm", failed: 0 };

  const pending = await db
    .select({ job: jobs })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(
      and(
        isNull(scores.jobId),
        ne(jobs.locClass, "reject"),
        notInArray(jobs.status, ["dismissed", "closed"]),
        lt(jobs.scoreFailures, MAX_SCORE_FAILURES),
        gte(postedOrSeen, freshSince(opts.now ?? Date.now())), // stale postings aren't worth the quota
      ),
    )
    .orderBy(desc(postedOrSeen), desc(jobs.id))
    .limit(opts.limit ?? BATCH_SIZE);

  const result: ScoreResult = { scored: 0, skipped: null, failed: 0 };
  for (const { job } of pending) {
    const askLocation = job.locClass === "unknown";
    try {
      const prompt = buildScorePrompt(profile.resumeText, profile, job, askLocation);
      const fit = fitReplySchema.parse(await llm.json(prompt, fitScoreSchema(askLocation)));
      if (askLocation && fit.locClass) {
        await db.update(jobs).set({ locClass: fit.locClass }).where(eq(jobs.id, job.id));
        if (fit.locClass === "reject") continue;
      }
      await db.insert(scores).values({
        jobId: job.id,
        score: fit.score,
        reasons: fit.reasons,
        redFlags: fit.redFlags,
        salary: fit.salary,
        model: llm.name,
        createdAt: opts.now ?? Date.now(),
      }).onConflictDoNothing();
      result.scored++;
    } catch (err) {
      result.failed++;
      opts.onError?.(job.id, err);
      const stop = batchStop(err);
      if (stop) {
        result.skipped = stop;
        break;
      }
      // Something about this job itself (blocked, unparseable reply): count it so it can't use up quota forever.
      await db.update(jobs).set({ scoreFailures: sql`${jobs.scoreFailures} + 1` }).where(eq(jobs.id, job.id));
    }
  }
  return result;
}
