import { Suspense } from "react";
import { JobList } from "@/components/job-list";
import { ShortcutHint } from "@/components/shortcut-hint";
import { Pager } from "@/components/pager";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { appDb, requestNow } from "@/lib/db/app";
import Link from "next/link";
import { parseJobFilters } from "@/lib/filters";
import { first, LIST_PAGE_SIZE, pageHref, pageWindow, parsePage, type Params } from "@/lib/paging";
import { countJobs, listJobs, toListItems } from "@/lib/repo/jobs";
import { cn } from "@/lib/utils";
import { redirect } from "next/navigation";
import type { Db } from "@/lib/db/client";
import { jobViewHref, parseJobView } from "@/lib/job-views";
import { AppliedResults } from "./applied-results";
import { JobViewTabs } from "./view-tabs";

export const metadata = { title: "Jobs" };

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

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
        <Results db={db} now={now} params={params} all={active} />
      )}
    </div>
  );
}

/** The All jobs tab: everything that passed the filters, best match first, with search, location, score and status filters. `all` is the unfiltered total. */
async function Results({ db, now, params, all }: { db: Db; now: number; params: Params; all: number }) {
  const value = (k: string) => first(params[k]) ?? "";
  const filterKeys = ["q", "loc", "minScore", "status"];
  const filtered = filterKeys.some((k) => value(k) !== "");
  const filters = parseJobFilters(params);
  // With no filters the tab's own count is the total. The page depends on the total, so the list waits for it.
  const total = filtered ? await countJobs(db, filters) : all;
  const win = pageWindow(total, parsePage(params), LIST_PAGE_SIZE);
  const jobs = await listJobs(db, { ...filters, limit: LIST_PAGE_SIZE, offset: win.offset });

  return (
    <div className="space-y-4">
      {/* Keyed on the filters, so Clear or Back resets the fields too (a select ignores a new defaultValue). */}
      <form key={filterKeys.map(value).join("\u0000")} className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap" role="search">
        <input type="hidden" name="view" value="all" />
        <Input
          name="q"
          defaultValue={value("q")}
          placeholder="Search title or company"
          aria-label="Search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          className="col-span-2 w-full sm:w-64"
        />
        <select name="loc" defaultValue={value("loc")} aria-label="Location" className={cn(selectClass, "w-full sm:w-auto")}>
          <option value="">Any location</option>
          <option value="remote_us">Remote US</option>
          <option value="south_florida">South Florida</option>
          <option value="unknown">Unknown</option>
        </select>
        <select name="minScore" defaultValue={value("minScore")} aria-label="Minimum score" className={cn(selectClass, "w-full sm:w-auto")}>
          <option value="">Any score</option>
          <option value="85">85+</option>
          <option value="70">70+</option>
          <option value="50">50+</option>
        </select>
        <select name="status" defaultValue={value("status")} aria-label="Status" className={cn(selectClass, "w-full sm:w-auto")}>
          <option value="">Active</option>
          <option value="queued">Queued</option>
          <option value="dismissed">Dismissed</option>
          <option value="closed">Closed</option>
          <option value="all">All</option>
        </select>
        <Button type="submit" variant="outline">
          Filter
        </Button>
        {filtered && (
          <Link href={jobViewHref("all")} className={cn(buttonVariants({ variant: "ghost" }), "justify-self-start")}>
            Clear
          </Link>
        )}
        <span className="text-right font-mono text-xs text-muted-foreground sm:ml-auto">
          {win.total} {win.total === 1 ? "job" : "jobs"}
        </span>
      </form>
      {/* Keyed on the view and page, so rows touched in one list don't follow you to another. */}
      <JobList key={`all:${win.page}`} jobs={toListItems(jobs)} now={now} keyboard empty="No jobs match these filters." />
      <Pager label="Jobs pages" window={win} href={(page) => pageHref("/jobs", params, page)} />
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
