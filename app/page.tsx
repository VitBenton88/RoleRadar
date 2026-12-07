import Link from "next/link";
import { Suspense } from "react";
import { AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { JobList, ShortcutHint } from "@/components/job-list";
import { SourceHealthStrip } from "@/components/source-health";
import { Button, buttonVariants } from "@/components/ui/button";
import { WorkerStatusLine } from "@/components/worker-status";
import { appDb, requestNow } from "@/lib/db/app";
import { getLlm } from "@/lib/llm";
import { FRESH_DAYS } from "@/lib/freshness";
import { parsePage } from "@/lib/filters";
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

async function DashboardContent({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const newPage = parsePage(await searchParams);
  const db = await appDb();
  const now = await requestNow();
  const d = await getDashboard(db, now, { newPage });
  const needsLlm = getLlm() === null;
  const keyboardOnTop = d.newTotal === 0;
  const attention = d.sourceHealth.filter((s) => needsAttention(s, now));

  return (
    <div className="space-y-10">
      <WorkerStatusLine d={d} now={now} attention={attention.length} />
      {(d.needsResume || needsLlm) && (
        <div className="space-y-2">
          {d.needsResume && (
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
      )}

      {d.newTotal > 0 ? (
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
          {d.newPageCount > 1 && <NewPager d={d} />}
        </section>
      ) : (
        <EmptyLine
          title="New"
          note={`You're all caught up. The worker checks company boards every ${COMPANY_CHECK_MINUTES} minutes.`}
        />
      )}

      {d.queued.length > 0 && (
        <section aria-labelledby="queued-heading" className="space-y-3">
          <h2 id="queued-heading" className="text-base font-semibold">
            Queued to apply <span className="font-mono text-muted-foreground">({d.queued.length})</span>
          </h2>
          <JobList jobs={toListItems(d.queued)} now={now} queueActions empty="Nothing queued." />
        </section>
      )}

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
          {/* Shortcuts drive one list at a time: New when it has jobs, otherwise this one. */}
          {keyboardOnTop && d.topMatches.length > 0 && <ShortcutHint />}
        </div>
        <JobList
          jobs={toListItems(d.topMatches)}
          now={now}
          keyboard={keyboardOnTop}
          empty={`No jobs scored ${TOP_MATCH_MIN}+ in the last ${FRESH_DAYS} days.`}
        />
      </section>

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

const pageHref = (page: number) => (page === 1 ? "/#new-heading" : `/?page=${page}#new-heading`);

/** Previous / Next under the New list. The ends stay as disabled buttons so the row doesn't shift. */
function NewPager({ d }: { d: Dashboard }) {
  const { newPage: page, newPageCount: pages, newTotal: total } = d;
  const from = (page - 1) * NEW_PAGE_SIZE + 1;
  const to = Math.min(page * NEW_PAGE_SIZE, total);
  const prev = (
    <>
      <ChevronLeft data-icon="inline-start" aria-hidden />
      Previous
    </>
  );
  const next = (
    <>
      Next
      <ChevronRight data-icon="inline-end" aria-hidden />
    </>
  );
  return (
    <nav aria-label="New jobs pages" className="flex items-center justify-between gap-4">
      {page > 1 ? (
        <Link href={pageHref(page - 1)} className={buttonVariants({ variant: "outline" })}>
          {prev}
        </Link>
      ) : (
        <Button variant="outline" disabled>
          {prev}
        </Button>
      )}
      <p aria-live="polite" className="font-mono text-xs text-muted-foreground">
        {from}–{to} of {total}
        <span className="sr-only">
          , page {page} of {pages}
        </span>
      </p>
      {page < pages ? (
        <Link href={pageHref(page + 1)} className={buttonVariants({ variant: "outline" })}>
          {next}
        </Link>
      ) : (
        <Button variant="outline" disabled>
          {next}
        </Button>
      )}
    </nav>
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
