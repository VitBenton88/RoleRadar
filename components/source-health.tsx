import type { SourceHealth } from "@/lib/repo/dashboard";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

export function SourceHealthStrip({ sources, now }: { sources: SourceHealth[]; now: number }) {
  if (sources.length === 0) {
    return <p className="text-sm text-muted-foreground">No runs yet. Start the worker with <code className="font-mono">npm run worker</code>.</p>;
  }
  return (
    <ul className="flex flex-wrap gap-2">
      {sources.map((s) => (
        <li
          key={s.source}
          title={s.error ?? `Last run ${new Date(s.lastRunAt).toLocaleString()}`}
          className="flex items-center gap-2 rounded-md border border-border/60 bg-card px-2.5 py-1.5 text-xs"
        >
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", s.ok ? "bg-emerald-500" : "bg-red-500")}
          />
          <span className="font-mono">{s.source}</span>
          <span className="text-muted-foreground">{timeAgo(s.lastRunAt, now)}</span>
          <span className="sr-only">{s.ok ? "healthy" : `error: ${s.error}`}</span>
        </li>
      ))}
    </ul>
  );
}
