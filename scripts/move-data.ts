/**
 * One-time move of the database and resume out of the repo's data/ folder (which may be synced by
 * iCloud) into the per-user data folder (Application Support on macOS). Run with the app stopped:
 *   npm run db:move
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { moveDatabase } from "@/lib/db/move";
import { dataDir } from "@/lib/paths";

const OLD_URL = "file:data/roleradar.db";
const OLD_FILE = "data/roleradar.db";
const OLD_RESUME = "data/resume.pdf";
const ENV_FILE = ".env.local";

/** PIDs of processes holding the old database open (lsof exits 1 when there are none). */
function openBy(files: string[]): string {
  try {
    return execFileSync("lsof", ["-t", ...files], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch (err) {
    return String((err as { stdout?: string }).stdout ?? "").trim();
  }
}

async function main() {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const configured = process.env.DATABASE_URL;
  if (configured && configured !== OLD_URL) {
    console.log(`DATABASE_URL is set to ${configured}; that's a custom location, so nothing was moved.`);
    return;
  }
  if (!existsSync(OLD_FILE)) {
    console.log(`No ${OLD_FILE} here; nothing to move.`);
    return;
  }
  const toDir = dataDir();
  if (path.resolve(toDir) === path.resolve("data")) {
    console.log("On this platform the data folder is already data/; nothing to move.");
    return;
  }
  const pids = openBy([OLD_FILE, `${OLD_FILE}-wal`].filter((f) => existsSync(f)));
  if (pids) {
    console.error(`The database is in use (process ${pids.split("\n").join(", ")}). Stop npm run dev:all and try again.`);
    process.exitCode = 1;
    return;
  }

  const moved = await moveDatabase({ fromUrl: OLD_URL, fromResume: OLD_RESUME, toDir });
  console.log(`Database copied to ${moved.db}`);
  if (moved.resume) console.log(`Resume copied to ${moved.resume}`);

  // .env.local still pointing at the old file would override the new default; comment out just that line.
  if (existsSync(ENV_FILE)) {
    const before = readFileSync(ENV_FILE, "utf8");
    const after = before.replace(
      /^DATABASE_URL=file:data\/roleradar\.db[ \t]*$/m,
      "# DATABASE_URL=file:data/roleradar.db  (moved out of the repo by npm run db:move)",
    );
    if (after !== before) {
      writeFileSync(ENV_FILE, after);
      console.log(`Commented out DATABASE_URL in ${ENV_FILE}.`);
    }
  }
  console.log("\nStart the app again. Once everything looks right, delete the old copies:");
  console.log("  rm data/roleradar.db data/roleradar.db-wal data/roleradar.db-shm data/resume.pdf");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
