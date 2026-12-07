import Link from "next/link";
import { JobList } from "@/components/job-list";
import { Pager } from "@/components/pager";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Db } from "@/lib/db/client";
import { parseJobFilters } from "@/lib/filters";
import { jobViewHref } from "@/lib/job-views";
import { first, LIST_PAGE_SIZE, pageHref, pageWindow, parsePage, type Params } from "@/lib/paging";
import { countJobs, listJobs, toListItems } from "@/lib/repo/jobs";
import { cn } from "@/lib/utils";

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** The URL params the filter form sets. */
const FILTER_KEYS = ["q", "loc", "minScore", "status"] as const;

/** The search box and the location, score and status filters, filled in from the URL, with how many jobs match. */
function JobFilterForm({ params, total }: { params: Params; total: number }) {
  const value = (k: string) => first(params[k]) ?? "";
  const filtered = FILTER_KEYS.some((k) => value(k) !== "");
  return (
    // Keyed on the filters, so Clear or Back resets the fields too (a select ignores a new defaultValue).
    <form key={FILTER_KEYS.map(value).join("\u0000")} className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap" role="search">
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
        {total} {total === 1 ? "job" : "jobs"}
      </span>
    </form>
  );
}

/** The Jobs page's All jobs tab: everything that passed the filters, best match first. `all` is the unfiltered total. */
export async function AllResults({ db, now, params, all }: { db: Db; now: number; params: Params; all: number }) {
  const filtered = FILTER_KEYS.some((k) => first(params[k]));
  const filters = parseJobFilters(params);
  // With no filters the tab's own count is the total. The page depends on the total, so the list waits for it.
  const total = filtered ? await countJobs(db, filters) : all;
  const win = pageWindow(total, parsePage(params), LIST_PAGE_SIZE);
  const jobs = await listJobs(db, { ...filters, limit: LIST_PAGE_SIZE, offset: win.offset });

  return (
    <div className="space-y-4">
      <JobFilterForm params={params} total={total} />
      {/* Keyed on the view and page, so rows touched in one list don't follow you to another. */}
      <JobList key={`all:${win.page}`} jobs={toListItems(jobs)} now={now} keyboard empty="No jobs match these filters." />
      <Pager label="Jobs pages" window={win} href={(page) => pageHref("/jobs", params, page)} />
    </div>
  );
}
