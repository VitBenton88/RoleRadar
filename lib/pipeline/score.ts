import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { jobs, scores } from "@/lib/db/schema";
import { getLlm, type Llm } from "@/lib/llm";
import { buildScorePrompt, fitScoreSchema } from "@/lib/llm/prompts";
import { getProfile } from "@/lib/repo/profile";

export type ScoreResult = { scored: number; skipped: "no_resume" | "no_llm" | null; failed: number };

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
  const profile = await getProfile(db);
  if (!profile?.resumeText) return { scored: 0, skipped: "no_resume", failed: 0 };
  if (!llm) return { scored: 0, skipped: "no_llm", failed: 0 };

  const pending = await db
    .select({ job: jobs })
    .from(jobs)
    .leftJoin(scores, eq(scores.jobId, jobs.id))
    .where(and(isNull(scores.jobId), ne(jobs.locClass, "reject"), ne(jobs.status, "dismissed")))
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
      });
      result.scored++;
    } catch (err) {
      result.failed++;
      opts.onError?.(job.id, err);
    }
  }
  return result;
}
