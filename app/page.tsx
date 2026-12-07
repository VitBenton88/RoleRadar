import Link from "next/link";
import { Suspense } from "react";
import { AlertCircle } from "lucide-react";
import { JobList } from "@/components/job-list";
import { ShortcutHint } from "@/components/shortcut-hint";
import { Pager } from "@/components/pager";
import { SourceHealthStrip } from "@/components/source-health";
import { WorkerStatusLine } from "@/components/worker-status";
import { appDb, requestNow } from "@/lib/db/app";
import { getLlm } from "@/lib/llm";
import { FRESH_DAYS } from "@/lib/freshness";
import { pageHref, pageWindow, parsePage } from "@/lib/paging";
import { getDashboard, NEW_PAGE_SIZE, TOP_MATCH_MIN, type Dashboard } from "@/lib/repo/dashboard";
import { COMPANY_CHECK_MINUTES, needsAttention } from "@/lib/schedule";
import { toListItems } from "@/lib/repo/jobs";

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
      <p>{children}</p>
    </div>
  );
}

/** An empty section as one quiet line instead of a big empty box. */
function EmptyLine({ title, note }: { title: string; note: string }) {
  return (
    <p className="text-sm">
      <span className="font-semibold">{title}</span> <span className="font-mono text-muted-foreground">(0)</span>
      <span className="text-muted-foreground"> · {note}</span>
    </p>
  );
}

/** What's missing before jobs can be scored. Nothing when scoring is set up. */
function SetupNotices({ needsResume, needsLlm }: { needsResume: boolean; needsLlm: boolean }) {
  if (!needsResume && !needsLlm) return null;
  return (
    <div className="space-y-2">
      {needsResume && (
        <Notice>
          <Link href="/profile" className="font-medium underline underline-offset-4">
            Upload your resume
          </Link>{" "}
          to enable scoring.
        </Notice>
      )}
      {needsLlm && (
        <Notice>
          Scoring is off: add <code className="font-mono">GEMINI_API_KEY</code> to{" "}
          <code className="font-mono">.env.local</code> (free at Google AI Studio), or set{" "}
          <code className="font-mono">LLM_PROVIDER=ollama</code>.
        </Notice>
      )}
    </div>
  );
}

/** Fresh jobs you haven't acted on, a page at a time. The shortcuts drive this list whenever it has jobs. */
function NewSection({ d, now }: { d: Dashboard; now: number }) {
  if (d.newTotal === 0) {
    return (
      <EmptyLine title="New" note={`You're all caught up. The worker checks company boards every ${COMPANY_CHECK_MINUTES} minutes.`} />
    );
  }
  return (
    <section aria-labelledby="new-heading" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-64 flex-1">
          <h2 id="new-heading" className="scroll-mt-6 text-base font-semibold">
            New{" "}
            <span className="font-mono text-muted-foreground">
              ({d.newTotal}
              {d.unreadCount > 0 && ` · ${d.unreadCount} unread`})
            </span>
          </h2>
          <p className="text-xs text-pretty text-muted-foreground">
            Posted in the last {FRESH_DAYS} days. Mark applied, queue or dismiss a job to clear it.
          </p>
        </div>
        <ShortcutHint />
      </div>
      {/* Keyed on the page, so rows touched on one page don't follow you to the next. */}
      <JobList key={d.newPage} jobs={toListItems(d.newJobs)} now={now} keyboard empty="You're all caught up." />
      <Pager
        label="New jobs pages"
        window={pageWindow(d.newTotal, d.newPage, NEW_PAGE_SIZE)}
        href={(page) => pageHref("/", {}, page, "new-heading")}
      />
    </section>
  );
}

/** Jobs you queued to apply to. The page shows an empty queue as a line further down instead. */
function QueuedSection({ d, now }: { d: Dashboard; now: number }) {
  return (
    <section aria-labelledby="queued-heading" className="space-y-3">
      <h2 id="queued-heading" className="text-base font-semibold">
        Queued to apply <span className="font-mono text-muted-foreground">({d.queued.length})</span>
      </h2>
      <JobList jobs={toListItems(d.queued)} now={now} queueActions empty="Nothing queued." />
    </section>
  );
}

/** The best-scored fresh jobs. The shortcuts drive this list when New is empty. */
function TopMatchesSection({ d, now, keyboard }: { d: Dashboard; now: number; keyboard: boolean }) {
  return (
    <section aria-labelledby="top-heading" className="space-y-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="top-heading" className="text-base font-semibold">
            Top matches
          </h2>
          <p className="text-xs text-muted-foreground">
            Scored {TOP_MATCH_MIN}+ and posted in the last {FRESH_DAYS} days
          </p>
        </div>
        {keyboard && d.topMatches.length > 0 && <ShortcutHint />}
      </div>
      <JobList
        jobs={toListItems(d.topMatches)}
        now={now}
        keyboard={keyboard}
        empty={`No jobs scored ${TOP_MATCH_MIN}+ in the last ${FRESH_DAYS} days.`}
      />
    </section>
  );
}

async function DashboardContent({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const newPage = parsePage(await searchParams);
  const db = await appDb();
  const now = await requestNow();
  const d = await getDashboard(db, now, { newPage });
  // Shortcuts drive one list at a time: New when it has jobs, otherwise Top matches.
  const shortcutsOnTopMatches = d.newTotal === 0;
  const attention = d.sourceHealth.filter((s) => needsAttention(s, now));

  return (
    <div className="space-y-10">
      <WorkerStatusLine d={d} now={now} attention={attention.length} />
      <SetupNotices needsResume={d.needsResume} needsLlm={getLlm() === null} />
      <NewSection d={d} now={now} />
      {d.queued.length > 0 && <QueuedSection d={d} now={now} />}
      <TopMatchesSection d={d} now={now} keyboard={shortcutsOnTopMatches} />
      {/* An empty queue is a quiet line below the lists, not a section above them. */}
      {d.queued.length === 0 && <EmptyLine title="Queued to apply" note="Press a on a job to queue it here." />}
      {(attention.length > 0 || d.sourceHealth.length === 0) && (
        <section id="sources" aria-labelledby="sources-heading" className="space-y-3">
          <h2 id="sources-heading" className="text-sm font-medium text-muted-foreground">
            Sources needing attention
          </h2>
          <SourceHealthStrip sources={attention} now={now} />
        </section>
      )}
    </div>
  );
}

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <DashboardContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
