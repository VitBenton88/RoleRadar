import Link from "next/link";
import { JobList } from "@/components/job-list";
import { Pager } from "@/components/pager";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Db } from "@/lib/db/client";
import { parseJobFilters } from "@/lib/filters";
import { jobViewHref } from "@/lib/job-views";
import { LIST_PAGE_SIZE, pageHref, pageWindow, parsePage, type Params } from "@/lib/paging";
import { countJobs, listJobs, toListItems } from "@/lib/repo/jobs";

const applications = (n: number) => (n === 1 ? "application" : "applications");

/** The Jobs page's Applied tab: every job marked applied, most recently applied first. `all` is how many there are. */
export async function AppliedResults({ db, now, params, all }: { db: Db; now: number; params: Params; all: number }) {
  // Only the search text comes from the URL: this tab always lists applied jobs.
  const q = parseJobFilters(params).q ?? "";
  const matched = q ? await countJobs(db, { status: "applied", q }) : all;
  // The page depends on the count, so the list waits for it.
  const win = pageWindow(matched, parsePage(params), LIST_PAGE_SIZE);
  const jobs = await listJobs(db, { status: "applied", q, order: "recentlyApplied", limit: LIST_PAGE_SIZE, offset: win.offset });
  const clearHref = jobViewHref("applied");

  return (
    <div className="space-y-4">
      {(all > 0 || q) && (
        <form key={q} role="search" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="view" value="applied" />
          <Input
            name="q"
            defaultValue={q}
            placeholder="Search title or company"
            aria-label="Search applications"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            className="w-full sm:w-64"
          />
          <Button type="submit" variant="outline">
            Search
          </Button>
          {/* With no matches the empty box below offers "Clear search" instead. */}
          {q && matched > 0 && (
            <Link href={clearHref} className={buttonVariants({ variant: "ghost" })}>
              Clear
            </Link>
          )}
          <p className="ml-auto font-mono text-xs text-muted-foreground">
            {q ? `${matched} of ${all} ${applications(all)}` : `${all} ${applications(all)}`}
          </p>
        </form>
      )}
      {q && matched === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          <p className="break-words">No applications match &ldquo;{q}&rdquo;.</p>
          <Link href={clearHref} className="mt-2 inline-block underline underline-offset-4 hover:text-foreground">
            Clear search
          </Link>
        </div>
      ) : (
        <>
          {/* Keyed on the view and page, so rows touched in one list don't follow you to another. */}
          <JobList
            key={`applied:${win.page}`}
            jobs={toListItems(jobs)}
            now={now}
            keyboard
            empty="Nothing marked applied yet. Press Mark applied on a job (or x) on the Dashboard or the All jobs tab."
          />
          <Pager label="Applied pages" window={win} href={(page) => pageHref("/jobs", params, page)} />
        </>
      )}
    </div>
  );
}
