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
  return out;
}

/** The Jobs page shows this many at a time, up to MAX_SHOWN. */
export const SHOW_STEP = 50;
export const MAX_SHOWN = 300;

/** How many jobs to show, from ?show= (a multiple of SHOW_STEP). */
export function shownCount(params: Params): number {
  const n = Number(first(params.show));
  if (!Number.isFinite(n) || n < SHOW_STEP) return SHOW_STEP;
  return Math.min(MAX_SHOWN, Math.floor(n / SHOW_STEP) * SHOW_STEP);
}

/** A 1-based page number from ?page=; anything that isn't a whole number from 1 means page 1. */
export function parsePage(params: Params): number {
  const raw = first(params.page);
  return raw && /^[1-9]\d*$/.test(raw) ? Number(raw) : 1;
}

/** Link to the same filtered list showing `show` jobs. */
export function showMoreHref(params: Params, show: number): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    const value = first(v);
    if (k !== "show" && value) q.set(k, value);
  }
  q.set("show", String(show));
  return `/jobs?${q}`;
}
