import { describe, expect, it } from "vitest";
import { FRESH_MATCH_MS, isFreshMatch, isPriorityJob } from "@/lib/match";
import type { JobStatus } from "@/lib/statuses";

const NOW = 1_000 * 86_400_000;
const MIN = 60_000;
const job = (over: Partial<{ score: number | null; status: JobStatus; postedAt: number | null }> = {}) => ({
  score: 90,
  status: "new" as JobStatus,
  postedAt: NOW - 60 * MIN,
  ...over,
});

describe("isFreshMatch", () => {
  it("needs an apply-today score", () => {
    expect(isFreshMatch(job({ score: 85 }), NOW)).toBe(true);
    expect(isFreshMatch(job({ score: 84 }), NOW)).toBe(false);
    expect(isFreshMatch(job({ score: null }), NOW)).toBe(false);
  });

  it("needs a posting date under 24 hours old", () => {
    expect(isFreshMatch(job({ postedAt: NOW - FRESH_MATCH_MS + MIN }), NOW)).toBe(true);
    expect(isFreshMatch(job({ postedAt: NOW - FRESH_MATCH_MS }), NOW)).toBe(false);
  });

  it("ignores jobs with no posting date, so a new source's backfill doesn't look fresh", () => {
    expect(isFreshMatch(job({ postedAt: null }), NOW)).toBe(false);
  });

  it("only flags jobs you can still act on", () => {
    for (const status of ["new", "seen", "queued"] as const) expect(isFreshMatch(job({ status }), NOW)).toBe(true);
    for (const status of ["applied", "dismissed", "closed"] as const) expect(isFreshMatch(job({ status }), NOW)).toBe(false);
  });
});

describe("isPriorityJob", () => {
  const local = (over: Parameters<typeof job>[0] = {}) => ({ ...job(over), locClass: "south_florida" as const });

  it("is a fresh match in South Florida", () => {
    expect(isPriorityJob(local(), NOW)).toBe(true);
    expect(isPriorityJob({ ...job(), locClass: "remote_us" }, NOW)).toBe(false);
  });

  it("needs everything a fresh match needs", () => {
    expect(isPriorityJob(local({ score: 84 }), NOW)).toBe(false);
    expect(isPriorityJob(local({ postedAt: NOW - FRESH_MATCH_MS - 60 * MIN }), NOW)).toBe(false);
    expect(isPriorityJob(local({ status: "applied" }), NOW)).toBe(false);
  });
});
