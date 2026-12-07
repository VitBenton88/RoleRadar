import type { Db } from "@/lib/db/client";
import type { ScoreResult } from "@/lib/pipeline/score";
import { logEvent, type NewEvent } from "@/lib/repo/events";
import type { RunResult } from "@/lib/repo/runs";
import { HOUR_MS } from "@/lib/time";

const n = (x: number) => x.toLocaleString("en-US");
const MAX_NAMED_FAILURES = 5;

/** A run becomes one summary entry, plus one problem entry if any company or the source failed. */
export function describeRun(r: RunResult): NewEvent[] {
  const parts = [
    r.companies !== undefined && `Checked ${n(r.companies)} ${r.companies === 1 ? "company" : "companies"}`,
    `${n(r.fetched)} postings`,
    `${n(r.kept)} matched`,
    `${n(r.inserted)} new`,
    r.closed > 0 && `${n(r.closed)} closed`,
    r.discovered?.length &&
      `${r.discovered.length} ${r.discovered.length === 1 ? "company" : "companies"} added (${r.discovered.join(", ")})`,
    ...(r.notes ?? []),
  ].filter(Boolean);
  const out: NewEvent[] = [
    { kind: "run", level: r.errors.length ? "warn" : "info", source: r.source, message: parts.join(" · ") },
  ];
  if (r.errors.length) {
    const named = r.errors.slice(0, MAX_NAMED_FAILURES).join("; ");
    const more = r.errors.length > MAX_NAMED_FAILURES ? `; and ${r.errors.length - MAX_NAMED_FAILURES} more` : "";
    out.push({ kind: "problem", level: "error", source: r.source, message: `${r.errors.length} failed: ${named}${more}` });
  }
  return out;
}

const jobsWord = (k: number) => `${k} ${k === 1 ? "job" : "jobs"}`;

/** A scoring pass as one entry, or null when there was nothing worth logging. */
export function describeScore(s: Pick<ScoreResult, "scored" | "failed" | "skipped">): NewEvent | null {
  const score = (level: NewEvent["level"], message: string): NewEvent => ({ kind: "score", level, message });
  switch (s.skipped) {
    case "busy":
      return null;
    case "no_resume":
      return score("warn", "Scoring skipped: upload your resume in Profile");
    case "no_llm":
      return score("warn", "Scoring skipped: no GEMINI_API_KEY (or set LLM_PROVIDER=ollama)");
    case "unavailable":
      return score(
        "warn",
        s.scored ? `Scored ${jobsWord(s.scored)}, then Gemini got overloaded; will retry next cycle` : "Gemini is overloaded right now; will retry next cycle",
      );
    case "daily_quota":
      return score(
        "warn",
        s.scored
          ? `Scored ${jobsWord(s.scored)}, then every Gemini model ran out of today's free quota; resumes after midnight Pacific`
          : "Every Gemini model is out of today's free quota; scoring resumes after midnight Pacific",
      );
    case "rate_limited":
      return score(
        "warn",
        s.scored ? `Scored ${jobsWord(s.scored)}, then hit the rate limit; will retry next cycle` : "Hit the Gemini rate limit; will retry next cycle",
      );
  }
  if (!s.scored && !s.failed) return null;
  if (s.failed) return score("warn", `Scored ${jobsWord(s.scored)} · ${s.failed} failed (will retry)`);
  return score("info", `Scored ${jobsWord(s.scored)}`);
}

const REPEAT_WINDOW_MS = HOUR_MS;

/**
 * Writes events to the activity log, dropping a warning/error identical to one logged in the
 * last hour (e.g. "no resume" after every run). Info entries are always written.
 */
export function createActivityLog(db: Db, clock: () => number = Date.now) {
  const lastSeen = new Map<string, number>();
  return async function log(e: NewEvent): Promise<boolean> {
    const now = clock();
    if (e.level !== "info") {
      const key = `${e.kind}|${e.source ?? ""}|${e.message}`;
      const prev = lastSeen.get(key);
      if (prev !== undefined && now - prev < REPEAT_WINDOW_MS) return false;
      lastSeen.set(key, now);
    }
    await logEvent(db, e, now);
    return true;
  };
}
