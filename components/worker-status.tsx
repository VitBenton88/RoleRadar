import Link from "next/link";
import type { Dashboard } from "@/lib/repo/dashboard";
import { timeAgo, timeUntil } from "@/lib/format";
import { cn } from "@/lib/utils";

/** One line: is the worker alive, what's it doing, and are the sources healthy. `attention` = sources needing a look. */
export function WorkerStatusLine({ d, now, attention }: { d: Dashboard; now: number; attention: number }) {
  const { running, lastSeenAt, nextCompanyCheckAt } = d.worker;
  const lastRunAt = d.sourceHealth.reduce<number | null>((m, s) => (m === null || s.lastRunAt > m ? s.lastRunAt : m), null);

  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-3 py-2 text-xs",
        running ? "border-border/60 bg-card text-muted-foreground" : "border-red-500/30 bg-red-500/5 text-foreground",
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", running ? "bg-emerald-500" : "bg-red-500")} />
      {running ? (
        <>
          <span className="font-medium text-foreground">Worker running</span>
          <span>· last check {timeAgo(lastRunAt, now)}</span>
          <span>· next company check {timeUntil(nextCompanyCheckAt, now)}</span>
          <span>
            · {d.counts.unscored} {d.counts.unscored === 1 ? "job" : "jobs"} waiting for a score
          </span>
          <span>· {d.counts.scoredToday} scored today</span>
          {d.sourceHealth.length > 0 &&
            (attention > 0 ? (
              <a href="#sources" className="text-amber-700 underline-offset-4 hover:underline dark:text-amber-400">
                · {attention} {attention === 1 ? "source needs" : "sources need"} attention
              </a>
            ) : (
              <span>· all {d.sourceHealth.length} sources healthy</span>
            ))}
        </>
      ) : (
        <span>
          <span className="font-medium">Worker not running</span>
          {lastSeenAt ? `, last seen ${timeAgo(lastSeenAt, now)}` : ""}. Start it with{" "}
          <code className="font-mono">npm run dev:all</code>.
        </span>
      )}
      <Link href="/activity" className="ml-auto underline-offset-4 hover:text-foreground hover:underline">
        Activity →
      </Link>
    </div>
  );
}
