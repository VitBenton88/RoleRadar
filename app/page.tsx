import Link from "next/link";
import { Suspense } from "react";
import { AlertCircle } from "lucide-react";
import { JobList, ShortcutHint } from "@/components/job-list";
import { SourceHealthStrip } from "@/components/source-health";
import { VisitTracker } from "@/components/visit-tracker";
import { WorkerStatusLine } from "@/components/worker-status";
import { appDb, requestNow } from "@/lib/db/app";
import { timeAgo } from "@/lib/format";
import { getLlm } from "@/lib/llm";
import { getDashboard, TOP_MATCH_MAX_AGE_DAYS, TOP_MATCH_MIN } from "@/lib/repo/dashboard";
import { toListItems } from "@/lib/repo/jobs";

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
      <p>{children}</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border/60 bg-card px-4 py-3 shadow-xs">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

async function DashboardContent() {
  const db = await appDb();
  const now = await requestNow();
  const d = await getDashboard(db, now);
  const needsLlm = getLlm() === null;

  return (
    <div className="space-y-10">
      <VisitTracker renderedAt={now} />
      <WorkerStatusLine d={d} now={now} />
      {(d.needsResume || needsLlm) && (
        <div className="space-y-2">
          {d.needsResume && (
            <Notice>
              <Link href="/settings" className="font-medium underline underline-offset-4">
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

      <section aria-labelledby="new-heading" className="space-y-3">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="new-heading" className="text-base font-semibold">
              New since last visit <span className="font-mono text-muted-foreground">({d.newSinceVisit.length})</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              {d.lastVisitAt ? `Last visit ${timeAgo(d.lastVisitAt, now)}` : "First visit: showing everything"}
            </p>
          </div>
          <ShortcutHint />
        </div>
        <JobList
          jobs={toListItems(d.newSinceVisit)}
          now={now}
          keyboard
          empty="Nothing new yet. The worker checks company boards every 20 minutes."
        />
      </section>

      <section aria-labelledby="queued-heading" className="space-y-3">
        <h2 id="queued-heading" className="text-base font-semibold">
          Queued to apply <span className="font-mono text-muted-foreground">({d.queued.length})</span>
        </h2>
        <JobList
          jobs={toListItems(d.queued)}
          now={now}
          queueActions
          empty="Nothing queued. Press a on a job to queue it here."
        />
      </section>

      <section aria-labelledby="top-heading" className="space-y-3">
        <div>
          <h2 id="top-heading" className="text-base font-semibold">
            Top matches
          </h2>
          <p className="text-xs text-muted-foreground">
            Scored {TOP_MATCH_MIN}+ and posted in the last {TOP_MATCH_MAX_AGE_DAYS} days
          </p>
        </div>
        <JobList
          jobs={toListItems(d.topMatches)}
          now={now}
          empty={`No jobs scored ${TOP_MATCH_MIN}+ in the last ${TOP_MATCH_MAX_AGE_DAYS} days.`}
        />
      </section>

      <section aria-label="Stats" className="grid grid-cols-3 gap-3">
        <Stat label="New" value={d.counts.new} />
        <Stat label="Waiting for a score" value={d.counts.unscored} />
        <Stat label="Scored today" value={d.counts.scoredToday} />
      </section>

      <section aria-labelledby="sources-heading" className="space-y-3">
        <h2 id="sources-heading" className="text-sm font-medium text-muted-foreground">
          Sources
        </h2>
        <SourceHealthStrip sources={d.sourceHealth} now={now} />
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Frontend and fullstack roles: remote US, or South Florida.</p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <DashboardContent />
      </Suspense>
    </div>
  );
}
