import type { LocClass } from "@/lib/db/schema";
import type { ListJobsOptions } from "@/lib/repo/jobs";
import { isJobStatus, type JobStatus } from "@/lib/statuses";

type Params = Record<string, string | string[] | undefined>;

const LOCS: LocClass[] = ["remote_us", "south_florida", "unknown"];
const ACTIVE: JobStatus[] = ["new", "seen", "queued"];

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();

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
  if (status !== "all") out.status = isJobStatus(status) ? [status] : ACTIVE;
  out.sort = first(params.sort) === "score" ? "score" : "newest";
  return out;
}
