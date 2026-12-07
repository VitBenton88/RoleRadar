import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { settings } from "@/lib/db/schema";
import { isSourceName, SOURCE_CATALOG, SOURCE_NAMES, type SourceName } from "@/lib/source-catalog";

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row?.value ?? null;
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

export async function getBoolSetting(db: Db, key: string, fallback: boolean): Promise<boolean> {
  const v = await getSetting(db, key);
  return v === null ? fallback : v === "1";
}

export async function setBoolSetting(db: Db, key: string, value: boolean): Promise<void> {
  await setSetting(db, key, value ? "1" : "0");
}

/** Government jobs (USAJOBS) were the first toggle; their keys predate the others and keep the user's choice. */
export const GOV_JOBS_KEY = "sources:govJobs";

/** The source the government-jobs setting turns on and off. */
export { GOV_SOURCE } from "@/lib/gov";

/** Where each source's switch is stored, and when it was last turned on (runs from before then are old news). */
const SOURCE_KEYS = Object.fromEntries(
  SOURCE_NAMES.map((name) => [
    name,
    name === "usajobs"
      ? { key: GOV_JOBS_KEY, sinceKey: "sources:govJobsSince" }
      : { key: `sources:${name}`, sinceKey: `sources:${name}:since` },
  ]),
) as Record<SourceName, { key: string; sinceKey: string }>;

const DEFAULT_ON = Object.fromEntries(SOURCE_CATALOG.map((s) => [s.name, s.defaultOn])) as Record<SourceName, boolean>;

export type SourceSetting = { enabled: boolean; since: number | null };

/** Whether the worker should run this source. A source without a switch always runs. */
export async function isSourceEnabled(db: Db, name: string): Promise<boolean> {
  if (!isSourceName(name)) return true;
  return getBoolSetting(db, SOURCE_KEYS[name].key, DEFAULT_ON[name]);
}

/** Every source's switch, in one query. */
export async function getSourceSettings(db: Db): Promise<Record<SourceName, SourceSetting>> {
  const keys = Object.values(SOURCE_KEYS).flatMap((k) => [k.key, k.sinceKey]);
  const rows = await db.select().from(settings).where(inArray(settings.key, keys));
  const value = new Map(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(
    SOURCE_NAMES.map((name) => {
      const { key, sinceKey } = SOURCE_KEYS[name];
      const stored = value.get(key);
      const since = Number(value.get(sinceKey) ?? NaN);
      return [name, { enabled: stored === undefined ? DEFAULT_ON[name] : stored === "1", since: Number.isFinite(since) ? since : null }];
    }),
  ) as Record<SourceName, SourceSetting>;
}

export async function setSourceEnabled(db: Db, name: SourceName, enabled: boolean, now: number = Date.now()): Promise<void> {
  const { key, sinceKey } = SOURCE_KEYS[name];
  await setBoolSetting(db, key, enabled);
  if (enabled) await setSetting(db, sinceKey, String(now));
}

const settingsInputSchema = z.object({ source: z.enum(SOURCE_NAMES), enabled: z.boolean() }).strict();
export type SettingsInput = z.infer<typeof settingsInputSchema>;

/** The body of PUT /api/settings: turn one source on or off. */
export function parseSettingsInput(raw: unknown): SettingsInput {
  return settingsInputSchema.parse(raw);
}
