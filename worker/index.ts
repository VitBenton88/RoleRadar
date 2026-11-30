import { existsSync, readFileSync } from "node:fs";
import { schedule } from "node-cron";
import { getDb, migrate } from "@/lib/db/client";
import type { RunResult } from "@/lib/pipeline/ingest";
import { createRunner } from "@/lib/pipeline/runner";
import { scorePending } from "@/lib/pipeline/score";
import { seedCompanies, type SeedCompany } from "@/lib/repo/companies";
import { ashby } from "@/lib/sources/ashby";
import { greenhouse } from "@/lib/sources/greenhouse";
import { hn } from "@/lib/sources/hn";
import { lever } from "@/lib/sources/lever";
import { remoteok } from "@/lib/sources/remoteok";
import { remotive } from "@/lib/sources/remotive";
import { workable } from "@/lib/sources/workable";

const SCHEDULES: [cron: string, sources: string[]][] = [
  ["*/20 * * * *", ["greenhouse", "lever", "ashby", "workable"]],
  ["0 * * * *", ["remotive", "remoteok"]],
  ["0 9 * * *", ["hn"]],
];

const log = (...args: unknown[]) => console.log(new Date().toISOString().slice(11, 19), "[worker]", ...args);

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const db = getDb();

async function afterRun(result: RunResult): Promise<void> {
  const errs = result.errors.length ? ` errors=${result.errors.length}` : "";
  log(`${result.source}: fetched=${result.fetched} kept=${result.kept}${errs}`);
  const s = await scorePending(db, undefined, {
    onError: (id, err) => log(`score job ${id} failed:`, err instanceof Error ? err.message.slice(0, 160) : err),
  });
  if (s.skipped === "no_resume") log("scoring skipped: upload a resume in Settings");
  else if (s.skipped === "no_llm") log("scoring skipped: set GEMINI_API_KEY (or LLM_PROVIDER=ollama)");
  else if (s.skipped === "rate_limited") log(`scored=${s.scored}; rate-limited by the LLM, will retry next cycle`);
  else if (s.skipped === "unavailable") log(`scored=${s.scored}; the model is overloaded right now, will retry next cycle`);
  else if (s.scored || s.failed) log(`scored=${s.scored} failed=${s.failed}`);
}

async function main() {
  await migrate(db);
  const seeds = JSON.parse(readFileSync("data/seed-companies.json", "utf8")) as SeedCompany[];
  const added = await seedCompanies(db, seeds);
  if (added) log(`seeded ${added} companies`);

  const runner = createRunner(db, {
    companies: [greenhouse, lever, ashby, workable],
    boards: [remotive, remoteok, hn],
    afterRun,
  });

  const runMany = async (names: string[]) => {
    for (const name of names) {
      const r = await runner.run(name).catch((err) => log(`${name}: crashed`, err));
      if (r === "skipped") log(`${name}: previous run still going, skipped`);
    }
  };

  const onceIdx = process.argv.indexOf("--once");
  if (onceIdx !== -1) {
    const target = process.argv[onceIdx + 1] ?? "all";
    await runMany(target === "all" ? runner.names : [target]);
    return;
  }

  for (const [cron, names] of SCHEDULES) schedule(cron, () => void runMany(names));
  log("scheduled:", SCHEDULES.map(([c, n]) => `${n.join(",")} @ ${c}`).join(" | "));
  await runMany(runner.names); // initial sweep on start
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
