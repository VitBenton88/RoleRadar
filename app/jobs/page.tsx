import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShortcutHint } from "@/components/shortcut-hint";
import { appDb, requestNow } from "@/lib/db/app";
import { parseJobFilters } from "@/lib/filters";
import { jobViewHref, parseJobView } from "@/lib/job-views";
import { first, type Params } from "@/lib/paging";
import { countJobs } from "@/lib/repo/jobs";
import { AllResults } from "./all-results";
import { AppliedResults } from "./applied-results";
import { JobViewTabs } from "./view-tabs";

export const metadata: Metadata = { title: "Jobs" };

/** The active tab's feed, under the tab bar. Each tab's count is its unfiltered total: active jobs, and applied ones. */
async function Feed({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const view = parseJobView(params);
  // Applied jobs have their own tab now; an old ?status=applied link lands there.
  if (view === "all" && first(params.status) === "applied") redirect(jobViewHref("applied"));
  const db = await appDb();
  const now = await requestNow();
  const [active, applied] = await Promise.all([countJobs(db, parseJobFilters({})), countJobs(db, { status: "applied" })]);

  return (
    <div className="space-y-4">
      <JobViewTabs view={view} counts={{ all: active, applied }} />
      {view === "applied" ? (
        <AppliedResults db={db} now={now} params={params} all={applied} />
      ) : (
        <AllResults db={db} now={now} params={params} all={active} />
      )}
    </div>
  );
}

export default function JobsPage({ searchParams }: PageProps<"/jobs">) {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-64 flex-1 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Jobs</h1>
          <p className="text-sm text-muted-foreground">The jobs you&apos;ve applied to, and everything that passed the title and location filters.</p>
        </div>
        <ShortcutHint />
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading jobs…</p>}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
