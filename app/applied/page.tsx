import Link from "next/link";
import { Suspense } from "react";
import { JobList, ShortcutHint } from "@/components/job-list";
import { Pager } from "@/components/pager";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { appDb, requestNow } from "@/lib/db/app";
import { parseJobFilters } from "@/lib/filters";
import { LIST_PAGE_SIZE, pageHref, pageWindow, parsePage } from "@/lib/paging";
import { countJobs, listJobs, toListItems } from "@/lib/repo/jobs";

export const metadata = { title: "Applied · RoleRadar" };

type SearchParams = Record<string, string | string[] | undefined>;

const applications = (n: number) => (n === 1 ? "application" : "applications");

async function AppliedList({ searchParams }: { searchParams: Promise<SearchParams> }) {
  // Only the search text comes from the URL: this page always lists applied jobs.
  const params = await searchParams;
  const q = parseJobFilters(params).q ?? "";
  const db = await appDb();
  const now = await requestNow();
  const [matched, total] = await Promise.all([
    countJobs(db, { status: "applied", q }),
    q ? countJobs(db, { status: "applied" }) : null,
  ]);
  const all = total ?? matched;
  // The page depends on the count, so the list waits for it.
  const win = pageWindow(matched, parsePage(params), LIST_PAGE_SIZE);
  const jobs = await listJobs(db, { status: "applied", q, order: "recentlyApplied", limit: LIST_PAGE_SIZE, offset: win.offset });

  return (
    <div className="space-y-4">
      {(all > 0 || q) && (
        <form key={q} role="search" className="flex flex-wrap items-center gap-2">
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
            <Link href="/applied" className={buttonVariants({ variant: "ghost" })}>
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
          <Link href="/applied" className="mt-2 inline-block underline underline-offset-4 hover:text-foreground">
            Clear search
          </Link>
        </div>
      ) : (
        <>
          {/* Keyed on the page, so rows touched on one page don't follow you to the next. */}
          <JobList
            key={win.page}
            jobs={toListItems(jobs)}
            now={now}
            keyboard
            empty="Nothing marked applied yet. Press Mark applied on a job (or x) on the Dashboard or Jobs page."
          />
          <Pager label="Applied pages" window={win} href={(page) => pageHref("/applied", params, page)} />
        </>
      )}
    </div>
  );
}

export default function AppliedPage({ searchParams }: PageProps<"/applied">) {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-64 flex-1 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Applied</h1>
          <p className="text-sm text-muted-foreground">
            Every job you&apos;ve marked applied, most recent first. Press Applied, or ⌘Z, to undo.
          </p>
        </div>
        <ShortcutHint />
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <AppliedList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
