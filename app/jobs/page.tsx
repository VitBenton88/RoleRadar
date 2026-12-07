import { Suspense } from "react";
import { JobList, ShortcutHint } from "@/components/job-list";
import { Pager } from "@/components/pager";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { appDb, requestNow } from "@/lib/db/app";
import Link from "next/link";
import { parseJobFilters } from "@/lib/filters";
import { LIST_PAGE_SIZE, pageHref, pageWindow, parsePage } from "@/lib/paging";
import { countJobs, listJobs, toListItems } from "@/lib/repo/jobs";
import { cn } from "@/lib/utils";

export const metadata = { title: "Jobs · RoleRadar" };

type SearchParams = Record<string, string | string[] | undefined>;

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

async function Results({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const filters = parseJobFilters(params);
  const db = await appDb();
  const now = await requestNow();
  // The page depends on the total, so the list waits for the count.
  const win = pageWindow(await countJobs(db, filters), parsePage(params), LIST_PAGE_SIZE);
  const jobs = await listJobs(db, { ...filters, limit: LIST_PAGE_SIZE, offset: win.offset });
  const value = (k: string) => (Array.isArray(params[k]) ? params[k]![0] : (params[k] as string | undefined)) ?? "";
  const filterKeys = ["q", "loc", "minScore", "status"];
  const filtered = filterKeys.some((k) => value(k).trim() !== "");

  return (
    <div className="space-y-4">
      {/* Keyed on the filters, so Clear or Back resets the fields too (a select ignores a new defaultValue). */}
      <form key={filterKeys.map(value).join("\u0000")} className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap" role="search">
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
          <option value="applied">Applied</option>
          <option value="dismissed">Dismissed</option>
          <option value="closed">Closed</option>
          <option value="all">All</option>
        </select>
        <Button type="submit" variant="outline">
          Filter
        </Button>
        {filtered && (
          <Link href="/jobs" className={cn(buttonVariants({ variant: "ghost" }), "justify-self-start")}>
            Clear
          </Link>
        )}
        <span className="text-right font-mono text-xs text-muted-foreground sm:ml-auto">
          {win.total} {win.total === 1 ? "job" : "jobs"}
        </span>
      </form>
      {/* Keyed on the page, so rows touched on one page don't follow you to the next. */}
      <JobList key={win.page} jobs={toListItems(jobs)} now={now} keyboard empty="No jobs match these filters." />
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
          <p className="text-sm text-muted-foreground">Everything that passed the title and location filters.</p>
        </div>
        <ShortcutHint />
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading jobs…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
