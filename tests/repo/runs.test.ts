import { describe, expect, it } from "vitest";
import { runs } from "@/lib/db/schema";
import { latestRuns, pruneRuns, recordRun, RUN_RETENTION_DAYS } from "@/lib/repo/runs";
import { testDb } from "../helpers/db";

const DAY = 86_400_000;
const result = (source: string) => ({ source, fetched: 0, kept: 0, inserted: 0, closed: 0, errors: [] });

describe("latestRuns", () => {
  it("still finds a daily source's last run after hundreds of newer runs from other sources", async () => {
    const db = await testDb();
    await recordRun(db, result("jsearch"), 1, 2);
    const many = Array.from({ length: 600 }, (_, i) => ({
      source: "greenhouse",
      startedAt: 10 + i,
      finishedAt: 11 + i,
      ok: true,
      fetched: 0,
      kept: 0,
      error: null,
    }));
    await db.insert(runs).values(many);

    const latest = new Map((await latestRuns(db)).map((r) => [r.source, r.startedAt]));
    expect(latest.get("jsearch")).toBe(1);
    expect(latest.get("greenhouse")).toBe(609);
  });
});

describe("pruneRuns", () => {
  it(`deletes runs older than ${RUN_RETENTION_DAYS} days and keeps newer ones`, async () => {
    const db = await testDb();
    const now = 100 * DAY;
    await recordRun(db, result("old"), now - (RUN_RETENTION_DAYS + 1) * DAY, now);
    await recordRun(db, result("recent"), now - DAY, now);

    expect(await pruneRuns(db, now)).toBe(1);
    expect((await db.select().from(runs)).map((r) => r.source)).toEqual(["recent"]);
  });
});
