import { describe, expect, it } from "vitest";
import { listEvents, logEvent, pruneEvents, recordHeartbeat, workerStatus } from "@/lib/repo/events";
import { nextTick } from "@/lib/schedule";
import { testDb } from "../helpers/db";

const MIN = 60_000;
const DAY = 86_400_000;

describe("events", () => {
  it("lists newest first and can show only problems", async () => {
    const db = await testDb();
    await logEvent(db, { kind: "worker", level: "info", message: "Worker started" }, 1);
    await logEvent(db, { kind: "problem", level: "error", source: "lever", message: "plaid: HTTP 404" }, 2);
    await logEvent(db, { kind: "score", level: "warn", message: "Gemini overloaded" }, 3);

    expect((await listEvents(db)).map((e) => e.message)).toEqual(["Gemini overloaded", "plaid: HTTP 404", "Worker started"]);
    expect((await listEvents(db, { problemsOnly: true })).map((e) => e.level)).toEqual(["warn", "error"]);
    expect((await listEvents(db))[1]).toMatchObject({ at: 2, kind: "problem", source: "lever" });
  });

  it("prunes events older than 30 days", async () => {
    const db = await testDb();
    const now = 100 * DAY;
    await logEvent(db, { kind: "worker", level: "info", message: "old" }, now - 31 * DAY);
    await logEvent(db, { kind: "worker", level: "info", message: "recent" }, now - 29 * DAY);
    expect(await pruneEvents(db, now)).toBe(1);
    expect((await listEvents(db)).map((e) => e.message)).toEqual(["recent"]);
  });
});

describe("workerStatus", () => {
  it("is not running before any heartbeat", async () => {
    expect(await workerStatus(await testDb(), 10 * MIN)).toEqual({ running: false, lastSeenAt: null });
  });

  it("is running within 3 minutes of the last heartbeat, and stale after", async () => {
    const db = await testDb();
    await recordHeartbeat(db, 10 * MIN);
    expect(await workerStatus(db, 12 * MIN)).toEqual({ running: true, lastSeenAt: 10 * MIN });
    expect(await workerStatus(db, 14 * MIN)).toEqual({ running: false, lastSeenAt: 10 * MIN });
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
  it("is due when never run or when the last run is older than the interval", async () => {
    const { isDue } = await import("@/lib/schedule");
    const H = 3_600_000;
    expect(isDue(null, 100 * H, 20)).toBe(true);
    expect(isDue(90 * H, 100 * H, 20)).toBe(false);
    expect(isDue(79 * H, 100 * H, 20)).toBe(true);
  });
});
