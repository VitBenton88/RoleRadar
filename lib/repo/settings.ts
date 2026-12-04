import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { settings } from "@/lib/db/schema";

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row?.value ?? null;
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

/** Government jobs (USAJOBS): off unless turned on in Settings. */
export const GOV_JOBS_KEY = "sources:govJobs";

/** The source the government-jobs setting turns on and off. */
export { GOV_SOURCE } from "@/lib/gov";

export async function getBoolSetting(db: Db, key: string, fallback: boolean): Promise<boolean> {
  const v = await getSetting(db, key);
  return v === null ? fallback : v === "1";
}

export async function setBoolSetting(db: Db, key: string, value: boolean): Promise<void> {
  await setSetting(db, key, value ? "1" : "0");
}

export const isGovJobsEnabled = (db: Db) => getBoolSetting(db, GOV_JOBS_KEY, false);

/** When government jobs were last turned on: USAJOBS runs from before then are old news. */
const GOV_JOBS_SINCE_KEY = "sources:govJobsSince";

export async function getGovJobs(db: Db): Promise<{ enabled: boolean; since: number | null }> {
  const [enabled, since] = await Promise.all([isGovJobsEnabled(db), getSetting(db, GOV_JOBS_SINCE_KEY)]);
  return { enabled, since: since === null ? null : Number(since) };
}

export async function setGovJobsEnabled(db: Db, enabled: boolean, now: number = Date.now()): Promise<void> {
  await setBoolSetting(db, GOV_JOBS_KEY, enabled);
  if (enabled) await setSetting(db, GOV_JOBS_SINCE_KEY, String(now));
}

const settingsInputSchema = z.object({ govJobsEnabled: z.boolean() }).strict();
export type SettingsInput = z.infer<typeof settingsInputSchema>;

/** The body of PUT /api/settings. */
export function parseSettingsInput(raw: unknown): SettingsInput {
  return settingsInputSchema.parse(raw);
}
