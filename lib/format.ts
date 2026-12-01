const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function timeAgo(t: number | null, now: number = Date.now()): string {
  if (t === null) return "—";
  const d = now - t;
  if (d < MIN) return "just now";
  if (d < HOUR) return `${Math.floor(d / MIN)}m ago`;
  if (d < DAY) return `${Math.floor(d / HOUR)}h ago`;
  return `${Math.floor(d / DAY)}d ago`;
}

export function timeUntil(t: number, now: number = Date.now()): string {
  const d = t - now;
  if (d <= 0) return "now";
  if (d < MIN) return "in under a minute";
  if (d < HOUR) return `in ${Math.floor(d / MIN)}m`;
  return `in ${Math.floor(d / HOUR)}h ${Math.floor((d % HOUR) / MIN)}m`;
}

/** "Today", "Yesterday", or e.g. "Wed, Nov 25" in local time. */
export function dayLabel(t: number, now: number = Date.now()): string {
  const startOf = (x: number) => new Date(x).setHours(0, 0, 0, 0);
  const days = Math.round((startOf(now) - startOf(t)) / DAY);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** Fixed locale so the server render and the browser agree (no hydration mismatch). */
export const formatDateTime = (t: number) =>
  new Date(t).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

/** "Nov 30", or empty for older applied jobs recorded before dates were kept. */
export function formatDay(t: number | null): string {
  return t ? new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
}
