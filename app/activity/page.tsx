import Link from "next/link";
import { Suspense } from "react";
import { AlertTriangle, CircleX, Info } from "lucide-react";
import { appDb, requestNow } from "@/lib/db/app";
import type { ActivityEvent } from "@/lib/db/schema";
import { dayLabel } from "@/lib/format";
import { countEvents, EVENT_RETENTION_DAYS, listEvents, pageInfo } from "@/lib/repo/events";
import { cn } from "@/lib/utils";

export const metadata = { title: "Activity · RoleRadar" };

const PAGE_SIZE = 20;

const LEVEL_ICON = {
  info: <Info className="size-3.5 text-muted-foreground" aria-label="Info" />,
  warn: <AlertTriangle className="size-3.5 text-amber-500" aria-label="Warning" />,
  error: <CircleX className="size-3.5 text-red-500" aria-label="Error" />,
} as const;

const KIND_LABEL: Record<ActivityEvent["kind"], string> = {
  run: "run",
  score: "scoring",
  worker: "worker",
  problem: "problem",
};

function groupByDay(events: ActivityEvent[], now: number) {
  const groups: { label: string; events: ActivityEvent[] }[] = [];
  for (const e of events) {
    const label = dayLabel(e.at, now);
    const last = groups.at(-1);
    if (last?.label === label) last.events.push(e);
    else groups.push({ label, events: [e] });
  }
  return groups;
}

async function Feed({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const problemsOnly = params.show === "problems";
  const db = await appDb();
  const now = await requestNow();
  const total = await countEvents(db, { problemsOnly });
  const { page, pages, offset } = pageInfo(typeof params.page === "string" ? params.page : undefined, total, PAGE_SIZE);
  const events = await listEvents(db, { problemsOnly, limit: PAGE_SIZE, offset });
  const href = (p: number) => {
    const q = new URLSearchParams();
    if (problemsOnly) q.set("show", "problems");
    if (p > 1) q.set("page", String(p));
    const qs = q.toString();
    return qs ? `/activity?${qs}` : "/activity";
  };
  const tab = (active: boolean) =>
    cn(
      "rounded-md px-2.5 py-1 text-sm transition-colors",
      active ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
    );

  return (
    <div className="space-y-6">
      <nav aria-label="Filter" className="flex gap-1">
        <Link href="/activity" className={tab(!problemsOnly)} aria-current={!problemsOnly ? "page" : undefined}>
          All
        </Link>
        <Link href="/activity?show=problems" className={tab(problemsOnly)} aria-current={problemsOnly ? "page" : undefined}>
          Problems only
        </Link>
      </nav>

      {events.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          {problemsOnly ? "No problems logged. Everything has been running cleanly." : "Nothing logged yet. Start the worker with npm run dev:all."}
        </p>
      ) : (
        groupByDay(events, now).map((g) => (
          <section key={g.label} aria-label={g.label} className="space-y-2">
            <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.label}</h2>
            <ol className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/60 bg-card shadow-xs">
              {g.events.map((e) => (
                <li key={e.id} className="flex items-start gap-3 px-3 py-2.5 text-sm sm:px-4">
                  <time
                    dateTime={new Date(e.at).toISOString()}
                    className="w-11 shrink-0 pt-px font-mono text-xs text-muted-foreground tabular-nums"
                  >
                    {new Date(e.at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })}
                  </time>
                  <span className="pt-0.5">{LEVEL_ICON[e.level]}</span>
                  <div className="min-w-0 flex-1">
                    <span className="mr-2 font-mono text-xs text-muted-foreground">
                      {e.source ?? KIND_LABEL[e.kind]}
                    </span>
                    <span className={cn("break-words", e.level === "error" && "text-red-600 dark:text-red-400")}>{e.message}</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-4 text-sm">
          {page > 1 ? (
            <Link href={href(page - 1)} className={tab(false)} rel="prev">
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="font-mono text-xs text-muted-foreground">
            Page {page} of {pages} · {total.toLocaleString("en-US")} entries
          </span>
          {page < pages ? (
            <Link href={href(page + 1)} className={tab(false)} rel="next">
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}

export default function ActivityPage({ searchParams }: PageProps<"/activity">) {
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
        <p className="text-sm text-muted-foreground">
          What the worker did: runs, scoring and problems. Kept for {EVENT_RETENTION_DAYS} days.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading activity…</p>}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
