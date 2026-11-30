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
