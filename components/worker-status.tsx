import Link from "next/link";
import type { Dashboard } from "@/lib/repo/dashboard";
import { timeAgo, timeUntil } from "@/lib/format";
import { cn } from "@/lib/utils";

export function WorkerStatusLine({ d, now }: { d: Dashboard; now: number }) {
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
