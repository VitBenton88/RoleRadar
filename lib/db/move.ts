import { existsSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { resumeFile } from "@/lib/paths";
import { saveProfile } from "@/lib/repo/profile";
import { getDb } from "./client";

export type MoveOptions = { fromUrl: string; fromResume: string; toDir: string };

/**
 * Copy the database (as one consistent file, WAL included) and the resume into `toDir`, and point the
 * profile at the new resume. The originals are left in place. Stop the app first.
 */
export async function moveDatabase({ fromUrl, fromResume, toDir }: MoveOptions) {
  const to = path.join(toDir, "roleradar.db");
  if (existsSync(to)) throw new Error(`${to} already exists; not overwriting it`);
  await mkdir(toDir, { recursive: true });

  await getDb(fromUrl).run(sql`VACUUM INTO ${to}`);

  let resume: string | null = null;
  if (existsSync(fromResume)) {
    resume = resumeFile(toDir);
    await copyFile(fromResume, resume);
    await saveProfile(getDb(`file:${to}`), { resumePath: resume });
  }
  return { db: to, resume };
}
