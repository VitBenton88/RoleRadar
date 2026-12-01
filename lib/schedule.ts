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
  return lastRunAt === null || now - lastRunAt >= hours * 3_600_000;
}

/** How often each source runs (minutes), matching the worker's schedules. Others are treated as daily. */
const SOURCE_EVERY_MINUTES: Record<string, number> = {
  greenhouse: COMPANY_CHECK_MINUTES,
  lever: COMPANY_CHECK_MINUTES,
  ashby: COMPANY_CHECK_MINUTES,
  workable: COMPANY_CHECK_MINUTES,
  remotive: 60,
  remoteok: 60,
  hn: 24 * 60,
  jsearch: 24 * 60,
};

/** A source is worth showing on the dashboard when its last run failed or it has missed two of its runs. */
export function needsAttention(s: { source: string; lastRunAt: number; ok: boolean }, now: number): boolean {
  const every = SOURCE_EVERY_MINUTES[s.source] ?? 24 * 60;
  return !s.ok || now - s.lastRunAt > 2 * every * 60_000;
}
