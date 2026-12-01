import os from "node:os";
import path from "node:path";

type Env = Record<string, string | undefined>;

/**
 * Where the database and resume live. On macOS that's Application Support: the repo may sit in an
 * iCloud-synced folder (Desktop/Documents), and iCloud syncing a live SQLite file can corrupt it.
 */
export function dataDir(
  env: Env = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = os.homedir(),
  cwd: string = process.cwd(),
): string {
  if (env.ROLERADAR_DATA_DIR) return env.ROLERADAR_DATA_DIR;
  return platform === "darwin" ? path.join(home, "Library", "Application Support", "RoleRadar") : path.join(cwd, "data");
}

export const defaultDbUrl = (dir: string = dataDir()) => `file:${path.join(dir, "roleradar.db")}`;
export const resumeFile = (dir: string = dataDir()) => path.join(dir, "resume.pdf");

/** Nightly snapshots. A closed single-file copy is safe for iCloud to sync, which gives an off-machine copy. */
export function backupDir(env: Env = process.env, home: string = os.homedir()): string {
  return env.ROLERADAR_BACKUP_DIR || path.join(home, "Documents", "RoleRadar Backups");
}
