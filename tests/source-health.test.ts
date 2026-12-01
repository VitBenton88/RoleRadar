import { describe, expect, it } from "vitest";
import { needsAttention } from "@/lib/schedule";

const MIN = 60_000;
const NOW = 1_000_000_000;
const run = (source: string, minutesAgo: number, ok = true) => ({ source, lastRunAt: NOW - minutesAgo * MIN, ok, error: ok ? null : "x" });

describe("needsAttention", () => {
  it("flags a source that failed or has missed two of its own runs", () => {
    expect(needsAttention(run("greenhouse", 30), NOW)).toBe(false); // every 20 min: one missed run is fine
    expect(needsAttention(run("greenhouse", 45), NOW)).toBe(true);
    expect(needsAttention(run("remotive", 90), NOW)).toBe(false); // hourly
    expect(needsAttention(run("remotive", 150), NOW)).toBe(true);
    expect(needsAttention(run("jsearch", 11 * 60), NOW)).toBe(false); // daily, on purpose
    expect(needsAttention(run("jsearch", 49 * 60), NOW)).toBe(true);
    expect(needsAttention(run("lever", 1, false), NOW)).toBe(true);
  });

  it("treats an unknown source as daily", () => {
    expect(needsAttention(run("newsource", 20 * 60), NOW)).toBe(false);
  });
});
