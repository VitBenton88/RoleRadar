import { GOV_SOURCE } from "@/lib/gov";
import { HOUR_MS } from "@/lib/time";

/** Company boards are checked on this interval (minutes). */
export const COMPANY_CHECK_MINUTES = 20;

/** The next wall-clock time that is a multiple of `everyMinutes` (e.g. :00, :20, :40), strictly after `now`. */
export function nextTick(now: number, everyMinutes: number): number {
  const d = new Date(now);
  d.setSeconds(0, 0);
  const next = (Math.floor(d.getMinutes() / everyMinutes) + 1) * everyMinutes;
  d.setMinutes(next);
  return d.getTime();
}

/** True if something last run at `lastRunAt` (null = never) should run again after `hours`. */
export function isDue(lastRunAt: number | null, now: number, hours: number): boolean {
  return lastRunAt === null || now - lastRunAt >= hours * HOUR_MS;
}

const DAILY_MINUTES = 24 * 60;

/** When the worker runs each source. `everyMinutes` is how often that cron fires, for spotting stale sources. */
export const SOURCE_SCHEDULES: { cron: string; everyMinutes: number; sources: string[] }[] = [
  { cron: `*/${COMPANY_CHECK_MINUTES} * * * *`, everyMinutes: COMPANY_CHECK_MINUTES, sources: ["greenhouse", "lever", "ashby", "workable"] },
  { cron: "0 * * * *", everyMinutes: 60, sources: ["remotive", "remoteok"] },
  { cron: "0 9 * * *", everyMinutes: DAILY_MINUTES, sources: ["hn"] },
  { cron: "0 8 * * *", everyMinutes: DAILY_MINUTES, sources: ["jsearch"] }, // ~5 requests/day against a 200/month free plan
  { cron: "0 7 * * *", everyMinutes: DAILY_MINUTES, sources: [GOV_SOURCE] }, // 2 requests/day; federal jobs
];

const SOURCE_EVERY_MINUTES: Record<string, number> = Object.fromEntries(
  SOURCE_SCHEDULES.flatMap((s) => s.sources.map((name) => [name, s.everyMinutes])),
);

/** A source is worth showing on the dashboard when its last run failed or it has missed two of its runs. */
export function needsAttention(s: { source: string; lastRunAt: number; ok: boolean }, now: number): boolean {
  const every = SOURCE_EVERY_MINUTES[s.source] ?? DAILY_MINUTES;
  return !s.ok || now - s.lastRunAt > 2 * every * 60_000;
}
