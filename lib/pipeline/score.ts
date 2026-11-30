import { and, desc, eq, isNull, ne, notInArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { jobs, scores } from "@/lib/db/schema";
import { getLlm, type Llm } from "@/lib/llm";
import { buildScorePrompt, fitScoreSchema } from "@/lib/llm/prompts";
import { getProfile } from "@/lib/repo/profile";

export type ScoreResult = {
  scored: number;
  /** busy: another pass is running; rate_limited: the provider said 429, so the batch stopped early. */
  skipped: "no_resume" | "no_llm" | "busy" | "rate_limited" | null;
  failed: number;
};

const RATE_LIMIT_RE = /\b429\b|RESOURCE_EXHAUSTED|rate limit|quota/i;
export const isRateLimit = (err: unknown) => RATE_LIMIT_RE.test(err instanceof Error ? err.message : String(err));

// Overlapping cron ticks each call scorePending; only one pass may run at a time.
let running = false;

const reply = z.object({
  score: z.number().transform((n) => Math.min(100, Math.max(0, Math.round(n)))),
  reasons: z.array(z.string()).transform((r) => r.slice(0, 3)),
  redFlags: z.array(z.string()),
  salary: z.string().nullable(),
  locClass: z.enum(["remote_us", "south_florida", "reject"]).optional(),
});

/**
 * Score jobs that have no score yet. Failures (quota, bad JSON) write nothing,
 * so the job is retried on the next cycle.
 */
export async function scorePending(
  db: Db,
  llm: Llm | null = getLlm(),
  opts: { limit?: number; onError?: (jobId: number, err: unknown) => void } = {},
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
  opts: { limit?: number; onError?: (jobId: number, err: unknown) => void },
): Promise<ScoreResult> {
  const profile = await getProfile(db);
  if (!profile?.resumeText) return { scored: 0, skipped: "no_resume", failed: 0 };
  if (!llm) return { scored: 0, skipped: "no_llm", failed: 0 };

  const pending = await db
    .select({ job: jobs })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(and(isNull(scores.jobId), ne(jobs.locClass, "reject"), notInArray(jobs.status, ["dismissed", "closed"])))
    .orderBy(desc(jobs.firstSeenAt))
    .limit(opts.limit ?? 25);

  const result: ScoreResult = { scored: 0, skipped: null, failed: 0 };
  for (const { job } of pending) {
    const askLocation = job.locClass === "unknown";
    try {
      const prompt = buildScorePrompt(profile.resumeText, profile, job, askLocation);
      const fit = reply.parse(await llm.json(prompt, fitScoreSchema(askLocation)));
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
        createdAt: Date.now(),
      }).onConflictDoNothing();
      result.scored++;
    } catch (err) {
      result.failed++;
      opts.onError?.(job.id, err);
      if (isRateLimit(err)) {
        result.skipped = "rate_limited"; // the rest would fail too; retry next cycle
        break;
      }
    }
  }
  return result;
}
