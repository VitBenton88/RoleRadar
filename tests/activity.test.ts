import { describe, expect, it } from "vitest";
import { describeRun, describeScore } from "@/lib/activity";

const run = { source: "greenhouse", fetched: 10177, kept: 34, inserted: 2, closed: 1, errors: [] as string[] };

describe("describeRun", () => {
  it("summarizes a company-board run", () => {
    expect(describeRun({ ...run, companies: 116 })).toEqual([
      {
        kind: "run",
        level: "info",
        source: "greenhouse",
        message: "Checked 116 companies · 10,177 postings · 34 matched · 2 new · 1 closed",
      },
    ]);
  });

  it("summarizes a board run without company or closed counts", () => {
    const [e] = describeRun({ ...run, source: "remotive", fetched: 15, kept: 2, inserted: 0, closed: 0 });
    expect(e.message).toBe("15 postings · 2 matched · 0 new");
  });

  it("mentions discovered companies and extra notes", () => {
    const [e] = describeRun({
      ...run,
      source: "jsearch",
      fetched: 50,
      kept: 6,
      inserted: 4,
      closed: 0,
      discovered: ["Acme", "Beta"],
      notes: ["172 requests left this month"],
    });
    expect(e.message).toBe("50 postings · 6 matched · 4 new · 2 companies added (Acme, Beta) · 172 requests left this month");
  });

  it("adds one problem entry listing failures, capped at 5 names", () => {
    const errors = ["a: HTTP 404", "b: HTTP 404", "c: HTTP 500", "d: timeout", "e: HTTP 404", "f: HTTP 404"];
    const [summary, problem] = describeRun({ ...run, companies: 116, errors });
    expect(summary.level).toBe("warn");
    expect(problem).toEqual({
      kind: "problem",
      level: "error",
      source: "greenhouse",
      message: "6 failed: a: HTTP 404; b: HTTP 404; c: HTTP 500; d: timeout; e: HTTP 404; and 1 more",
    });
  });
});

describe("describeScore", () => {
  it.each([
    [{ scored: 4, failed: 0, skipped: null }, "info", "Scored 4 jobs"],
    [{ scored: 1, failed: 0, skipped: null }, "info", "Scored 1 job"],
    [{ scored: 2, failed: 3, skipped: null }, "warn", "Scored 2 jobs · 3 failed (will retry)"],
    [{ scored: 0, failed: 1, skipped: "unavailable" }, "warn", "Gemini is overloaded right now; will retry next cycle"],
    [{ scored: 3, failed: 1, skipped: "rate_limited" }, "warn", "Scored 3 jobs, then hit the rate limit; will retry next cycle"],
    [{ scored: 0, failed: 0, skipped: "no_resume" }, "warn", "Scoring skipped: upload your resume in Settings"],
    [{ scored: 2, failed: 1, skipped: "daily_quota" }, "warn", "Scored 2 jobs, then every Gemini model ran out of today's free quota; resumes after midnight Pacific"],
    [{ scored: 0, failed: 1, skipped: "daily_quota" }, "warn", "Every Gemini model is out of today's free quota; scoring resumes after midnight Pacific"],
    [{ scored: 0, failed: 0, skipped: "no_llm" }, "warn", "Scoring skipped: no GEMINI_API_KEY (or set LLM_PROVIDER=ollama)"],
  ] as const)("%j → %s %s", (result, level, message) => {
    expect(describeScore(result)).toEqual({ kind: "score", level, message });
  });

  it("logs nothing when there was nothing to score or another pass was running", () => {
    expect(describeScore({ scored: 0, failed: 0, skipped: null })).toBeNull();
    expect(describeScore({ scored: 0, failed: 0, skipped: "busy" })).toBeNull();
  });
});

describe("createActivityLog", () => {
  it("suppresses an identical warning repeated within an hour, but always logs info", async () => {
    const { createActivityLog } = await import("@/lib/activity");
    const { listEvents } = await import("@/lib/repo/events");
    const { testDb } = await import("./helpers/db");
    const db = await testDb();
    let now = 0;
    const log = createActivityLog(db, () => now);
    const warn = { kind: "score" as const, level: "warn" as const, message: "Scoring skipped: upload your resume in Settings" };
    const info = { kind: "score" as const, level: "info" as const, message: "Scored 1 job" };

    expect(await log(warn)).toBe(true);
    now = 20 * 60_000;
    expect(await log(warn)).toBe(false);
    expect(await log(info)).toBe(true);
    expect(await log(info)).toBe(true);
    now = 61 * 60_000;
    expect(await log(warn)).toBe(true);
    expect(await log({ ...warn, message: "Gemini is overloaded right now; will retry next cycle" })).toBe(true);

    expect((await listEvents(db)).map((e) => e.at)).toEqual([61 * 60_000, 61 * 60_000, 20 * 60_000, 20 * 60_000, 0]);
  });
});
