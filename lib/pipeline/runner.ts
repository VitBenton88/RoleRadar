import type { Db } from "@/lib/db/client";
import type { BoardSource, CompanySource } from "@/lib/sources/types";
import type { RunResult } from "@/lib/repo/runs";
import { ingestBoardSource, ingestCompanySource } from "./ingest";

export type RunnerConfig = {
  companies: CompanySource[];
  boards: BoardSource[];
  /** Runs after every completed ingest (scoring hooks in here). */
  afterRun?: (result: RunResult) => Promise<void>;
  /** Checked before every run; a disabled source does nothing and records nothing. */
  isEnabled?: (name: string) => Promise<boolean>;
};

/** Runs sources by name with a per-source lock so overlapping cron ticks are skipped. */
export function createRunner(db: Db, config: RunnerConfig) {
  const running = new Set<string>();
  const names = [...config.companies.map((s) => s.name), ...config.boards.map((s) => s.name)];

  async function run(name: string): Promise<RunResult | "skipped" | "disabled"> {
    const company = config.companies.find((s) => s.name === name);
    const board = config.boards.find((s) => s.name === name);
    if (!company && !board) throw new Error(`Unknown source: ${name}`);
    if (config.isEnabled && !(await config.isEnabled(name))) return "disabled";
    if (running.has(name)) return "skipped";
    running.add(name);
    try {
      const result = company ? await ingestCompanySource(db, company) : await ingestBoardSource(db, board!);
      await config.afterRun?.(result);
      return result;
    } finally {
      running.delete(name);
    }
  }

  return { run, names };
}
