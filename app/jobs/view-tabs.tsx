import Link from "next/link";
import { JOB_VIEWS, jobViewHref, type JobView } from "@/lib/job-views";

const LABELS: Record<JobView, string> = { applied: "Applied", all: "All jobs" };

const tabClass =
  "relative -mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-foreground after:opacity-0 aria-[current=page]:text-foreground aria-[current=page]:after:opacity-100";

/** The Jobs page's two feeds, as links: each has its own URL, search and paging. */
export function JobViewTabs({ view, counts }: { view: JobView; counts: Record<JobView, number> }) {
  return (
    <nav aria-label="Job feeds" className="flex gap-1 border-b border-border">
      {JOB_VIEWS.map((v) => (
        <Link key={v} href={jobViewHref(v)} aria-current={v === view ? "page" : undefined} className={tabClass}>
          {LABELS[v]}
          <span className="font-mono text-xs tabular-nums text-muted-foreground">{counts[v]}</span>
        </Link>
      ))}
    </nav>
  );
}
