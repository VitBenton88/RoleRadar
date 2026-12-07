import { describe, expect, it } from "vitest";
import { isDue, needsAttention, nextTick } from "@/lib/schedule";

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

describe("nextTick", () => {
  it("returns the next wall-clock multiple of the interval", () => {
    const base = new Date(2026, 10, 30, 10, 0, 0, 0).getTime();
    expect(nextTick(base + 5 * MIN, 20)).toBe(base + 20 * MIN);
    expect(nextTick(base + 20 * MIN, 20)).toBe(base + 40 * MIN);
    expect(nextTick(base + 59 * MIN, 20)).toBe(base + 60 * MIN);
  });
});

describe("isDue", () => {
  it("is due when never run or when the last run is older than the interval", () => {
    const H = 3_600_000;
    expect(isDue(null, 100 * H, 20)).toBe(true);
    expect(isDue(90 * H, 100 * H, 20)).toBe(false);
    expect(isDue(79 * H, 100 * H, 20)).toBe(true);
  });
});
