import { Suspense } from "react";
import { JobList } from "@/components/job-list";
import { appDb, requestNow } from "@/lib/db/app";
import { listJobs, toListItems } from "@/lib/repo/jobs";

export const metadata = { title: "Applied · RoleRadar" };

async function AppliedList() {
  const db = await appDb();
  const now = await requestNow();
  const jobs = await listJobs(db, { status: "applied", sort: "applied", limit: 1000 });
  return (
    <div className="space-y-3">
      <p className="font-mono text-xs text-muted-foreground">
        {jobs.length} {jobs.length === 1 ? "application" : "applications"}
      </p>
      <JobList
        jobs={toListItems(jobs)}
        now={now}
        keyboard
        empty="Nothing marked applied yet. Check a job off (or press x) on the Dashboard or Jobs page."
      />
    </div>
  );
}

export default function AppliedPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Applied</h1>
        <p className="text-sm text-muted-foreground">
          Every job you&apos;ve marked applied, most recent first. Uncheck one to undo.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <AppliedList />
      </Suspense>
    </div>
  );
}
