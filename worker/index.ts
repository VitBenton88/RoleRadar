import { existsSync, readFileSync } from "node:fs";
import { schedule } from "node-cron";
import { createActivityLog, describeRun, describeScore } from "@/lib/activity";
import { errorMessage } from "@/lib/errors";
import { backupDb } from "@/lib/db/backup";
import { checkIntegrity, getDb, maintainDb, migrate } from "@/lib/db/client";
import { backupDir, resumeFile } from "@/lib/paths";
import type { RunResult } from "@/lib/repo/runs";
import { createRunner } from "@/lib/pipeline/runner";
import { scorePending } from "@/lib/pipeline/score";
import { seedCompanies, type SeedCompany } from "@/lib/repo/companies";
import { EVENT_RETENTION_DAYS, pruneEvents, recordHeartbeat } from "@/lib/repo/events";
import { latestRuns, pruneRuns, RUN_RETENTION_DAYS } from "@/lib/repo/runs";
import { getSourceSettings, isSourceEnabled, type SourceSetting } from "@/lib/repo/settings";
import { isDue, SOURCE_SCHEDULES } from "@/lib/schedule";
import { createJsearch } from "@/lib/sources/jsearch";
import { createUsajobs } from "@/lib/sources/usajobs";
import { ashby } from "@/lib/sources/ashby";
import { greenhouse } from "@/lib/sources/greenhouse";
import { hn } from "@/lib/sources/hn";
import { lever } from "@/lib/sources/lever";
import { remoteok } from "@/lib/sources/remoteok";
import { remotive } from "@/lib/sources/remotive";
import { workable } from "@/lib/sources/workable";

/** Sources that spend a paid/limited quota: skipped in the startup sweep unless they're overdue. */
const QUOTA_SOURCES = new Map([["jsearch", 20]]); // name → hours between runs
const HEARTBEAT_MS = 60_000;

const log = (...args: unknown[]) => console.log(new Date().toISOString().slice(11, 19), "[worker]", ...args);

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const db = getDb();
const activity = createActivityLog(db);

/** Never let the activity log take the worker down. */
const record = (...events: Parameters<typeof activity>[0][]) =>
  Promise.all(events.map((e) => activity(e))).catch((err) => log("activity log write failed:", err));

async function afterRun(result: RunResult): Promise<void> {
  const errs = result.errors.length ? ` errors=${result.errors.length}` : "";
  log(`${result.source}: fetched=${result.fetched} kept=${result.kept} new=${result.inserted}${errs}`);
  await record(...describeRun(result));

  const scoreResult = await scorePending(db, undefined, {
    onError: (id, err) => log(`score job ${id} failed:`, errorMessage(err).slice(0, 160)),
  });
  const entry = describeScore(scoreResult);
  if (entry) {
    log(entry.message);
    await record(entry);
  }
}

async function main() {
  await migrate(db, { safetyCopyDir: backupDir() });
  const seeds = JSON.parse(readFileSync("data/seed-companies.json", "utf8")) as SeedCompany[];
  const added = await seedCompanies(db, seeds);
  if (added) log(`seeded ${added} companies`);

  const runner = createRunner(db, {
    companies: [greenhouse, lever, ashby, workable],
    boards: [
      remotive,
      remoteok,
      hn,
      createJsearch(db, { apiKey: process.env.RAPIDAPI_KEY }),
      createUsajobs({ apiKey: process.env.USAJOBS_API_KEY, email: process.env.USAJOBS_EMAIL }),
    ],
    afterRun,
    // Read on every run, so a Settings switch applies without restarting the worker.
    isEnabled: (name) => isSourceEnabled(db, name),
  });

  /** `explicit`: the user named this source on the command line, so say why it didn't run. */
  const runMany = async (names: string[], explicit = false) => {
    for (const name of names) {
      const r = await runner.run(name).catch(async (err) => {
        log(`${name}: crashed`, err);
        await record({ kind: "problem", level: "error", source: name, message: `Run crashed: ${String(err).slice(0, 300)}` });
      });
      if (r === "skipped") log(`${name}: previous run still going, skipped`);
      if (r === "disabled" && explicit) log(`${name}: off in Settings → Job sources`);
    }
  };

  const onceIdx = process.argv.indexOf("--once");
  if (onceIdx !== -1) {
    const target = process.argv[onceIdx + 1] ?? "all";
    await runMany(target === "all" ? runner.names : [target], target !== "all");
    return;
  }

  // Long-running mode: heartbeat, lifecycle entries, daily cleanup.
  const beat = () => recordHeartbeat(db).catch((err) => log("heartbeat failed:", err));
  await beat();
  setInterval(beat, HEARTBEAT_MS);
  await record({ kind: "worker", level: "info", message: added ? `Worker started · added ${added} companies` : "Worker started" });

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    await record({ kind: "worker", level: "info", message: `Worker stopped (${signal})` });
    process.exit(0);
  };
  process.on("SIGINT", () => void stop("Ctrl+C"));
  process.on("SIGTERM", () => void stop("SIGTERM"));

  const prune = async () => {
    const removed = await pruneEvents(db).catch(() => 0);
    if (removed) log(`pruned ${removed} activity entries older than ${EVENT_RETENTION_DAYS} days`);
    const oldRuns = await pruneRuns(db).catch(() => 0);
    if (oldRuns) log(`pruned ${oldRuns} source runs older than ${RUN_RETENTION_DAYS} days`);
    const maintained = await maintainDb(db).catch((err) => log("database maintenance failed:", err));
    if (maintained?.checkpointBusy) {
      log("write-ahead log checkpoint was blocked by a reader; it'll be retried tomorrow");
      await record({ kind: "worker", level: "warn", message: "Database upkeep couldn't fold the write-ahead log back in (a reader was busy). It retries nightly." });
    }
    const integrity = await checkIntegrity(db).catch((err) => `check failed to run: ${errorMessage(err)}`);
    if (integrity !== "ok") {
      log("database integrity check:", integrity);
      await record({
        kind: "worker",
        level: "error",
        message: `Database integrity check found problems: ${integrity.slice(0, 300)}. Consider restoring from a backup.`,
      });
    }
  };
  await prune();
  schedule("0 3 * * *", () => void prune());

  // Daily snapshot to Documents. Also on start, so a Mac that slept through 3:30am still gets one.
  const backup = async () => {
    try {
      const file = await backupDb(db, { dir: backupDir(), resumeFile: resumeFile() });
      if (file) log(`backed up the database to ${file}`);
    } catch (err) {
      log("backup failed:", errorMessage(err));
      await record({ kind: "worker", level: "error", message: `Database backup failed: ${errorMessage(err)}` });
    }
  };
  await backup();
  schedule("30 3 * * *", () => void backup());

  for (const { cron, sources } of SOURCE_SCHEDULES) schedule(cron, () => void runMany(sources));
  const switches: Record<string, SourceSetting | undefined> = await getSourceSettings(db);
  const label = (n: string) => (switches[n]?.enabled === false ? `${n} (off)` : n);
  log("scheduled (as of start):", SOURCE_SCHEDULES.map((s) => `${s.sources.map(label).join(",")} @ ${s.cron}`).join(" | "));
  // Initial sweep on start. Quota-limited sources only run if overdue (e.g. the Mac slept through 8am).
  const lastRun = new Map((await latestRuns(db)).map((r) => [r.source, r.startedAt]));
  const now = Date.now();
  await runMany(
    runner.names.filter((n) => {
      const hours = QUOTA_SOURCES.get(n);
      return hours === undefined || isDue(lastRun.get(n) ?? null, now, hours);
    }),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
