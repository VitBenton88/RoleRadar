import { describe, expect, it } from "vitest";
import { createRunner } from "@/lib/pipeline/runner";
import { latestRuns } from "@/lib/repo/runs";
import type { BoardSource } from "@/lib/sources/types";
import { testDb } from "../helpers/db";

function slowBoard(name: string) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const src: BoardSource = { name, fetchAll: async () => (await gate, []) };
  return { src, release };
}

describe("createRunner", () => {
  it("skips a tick while the same source is still running", async () => {
    const db = await testDb();
    const { src, release } = slowBoard("slow");
    const runner = createRunner(db, { boards: [src], companies: [] });
    const first = runner.run("slow");
    expect(await runner.run("slow")).toBe("skipped");
    release();
    expect(await first).toMatchObject({ source: "slow", errors: [] });
    expect(await runner.run("slow")).not.toBe("skipped");
  });

  it("calls afterRun once per completed run", async () => {
    const db = await testDb();
    const seen: string[] = [];
    const src: BoardSource = { name: "b", fetchAll: async () => [] };
    const runner = createRunner(db, { boards: [src], companies: [], afterRun: async (r) => void seen.push(r.source) });
    await runner.run("b");
    expect(seen).toEqual(["b"]);
  });

  it("skips a disabled source without running, recording or calling afterRun", async () => {
    const db = await testDb();
    let fetched = 0;
    const seen: string[] = [];
    const src: BoardSource = { name: "gov", fetchAll: async () => (fetched++, []) };
    let enabled = false;
    const runner = createRunner(db, {
      boards: [src],
      companies: [],
      afterRun: async (r) => void seen.push(r.source),
      isEnabled: async (name) => name !== "gov" || enabled,
    });
    expect(await runner.run("gov")).toBe("disabled");
    expect([fetched, seen, await latestRuns(db)]).toEqual([0, [], []]);
    enabled = true;
    expect(await runner.run("gov")).toMatchObject({ source: "gov" });
    expect(fetched).toBe(1);
  });

  it("throws on an unknown source name", async () => {
    const runner = createRunner(await testDb(), { boards: [], companies: [] });
    await expect(runner.run("nope")).rejects.toThrow(/unknown source/i);
  });
});
