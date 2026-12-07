import type { LocClass } from "@/lib/db/schema";
import type { ListJobsOptions } from "@/lib/repo/jobs";
import { first, type Params } from "@/lib/paging";
import { ACTIVE_STATUSES, isJobStatus } from "@/lib/statuses";

const LOCS: LocClass[] = ["remote_us", "south_florida", "unknown"];

/** URL search params → listJobs options, dropping anything invalid. */
export function parseJobFilters(params: Params): ListJobsOptions {
  const out: ListJobsOptions = {};
  const q = first(params.q);
  if (q) out.q = q;
  const loc = first(params.loc) as LocClass | undefined;
  if (loc && LOCS.includes(loc)) out.locClass = loc;
  const min = Number(first(params.minScore));
  if (first(params.minScore) && Number.isFinite(min)) out.minScore = min;
  const status = first(params.status);
  if (status !== "all") out.status = isJobStatus(status) ? [status] : ACTIVE_STATUSES;
  return out;
}
