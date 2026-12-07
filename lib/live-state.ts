/** What the live-updates stream sends: enough to tell whether the page is out of date, and how. */
export type LiveSnapshot = {
  /** Changes when jobs arrive, get scored, close or are pruned: anything that changes job lists. */
  jobs: string;
  /** Changes on worker activity (runs, activity log), not on the minute heartbeat. */
  status: string;
  /** Fresh, visible jobs still in status "new". */
  newIds: number[];
};

export type SnapshotDiff = { jobsChanged: boolean; statusChanged: boolean; newJobs: number };

/** How `next` differs from the snapshot the page is showing; `newJobs` counts new jobs the page hasn't shown yet. */
export function compareSnapshots(shown: LiveSnapshot, next: LiveSnapshot): SnapshotDiff {
  const seen = new Set(shown.newIds);
  return {
    jobsChanged: next.jobs !== shown.jobs,
    statusChanged: next.status !== shown.status,
    newJobs: next.newIds.filter((id) => !seen.has(id)).length,
  };
}

/**
 * What the page should do with a new snapshot. Job-list changes wait behind the bar (`pending` = new-job count),
 * so lists never reorder while you read; worker activity alone refreshes quietly. When job lists match the page
 * again, the bar goes away. A refresh is safe then too, because it can't slip in unannounced jobs.
 */
export function decideUpdate(shown: LiveSnapshot, next: LiveSnapshot): { pending: number | null; refresh: boolean } {
  const diff = compareSnapshots(shown, next);
  if (diff.jobsChanged) return { pending: diff.newJobs, refresh: false };
  return { pending: null, refresh: diff.statusChanged };
}

export function newJobsLabel(n: number): string {
  if (n === 0) return "Jobs updated";
  return `${n} new ${n === 1 ? "job" : "jobs"}`;
}

/** How long to wait before reconnecting to the live stream after `attempt` failed tries: 1s, doubling, at most 30s. */
export function reconnectDelay(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 30_000);
}
