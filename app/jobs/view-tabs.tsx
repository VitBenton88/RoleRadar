import Link from "next/link";
import { jobViewHref, type JobView } from "@/lib/job-views";

const TABS: { view: JobView; label: string }[] = [
  { view: "all", label: "All jobs" },
  { view: "applied", label: "Applied" },
];

const tabClass =
  "relative -mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-foreground after:opacity-0 aria-[current=page]:text-foreground aria-[current=page]:after:opacity-100";

/** The Jobs page's two feeds, as links: each has its own URL, search and paging. */
export function JobViewTabs({ view, counts }: { view: JobView; counts: Record<JobView, number> }) {
  return (
    <nav aria-label="Job feeds" className="flex gap-1 border-b border-border">
      {TABS.map((t) => (
        <Link key={t.view} href={jobViewHref(t.view)} aria-current={t.view === view ? "page" : undefined} className={tabClass}>
          {t.label}
          <span className="font-mono text-xs tabular-nums text-muted-foreground">{counts[t.view]}</span>
        </Link>
      ))}
    </nav>
  );
}
