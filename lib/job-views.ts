/** The Jobs page's two feeds, chosen by ?view=: every job that passed the filters, or the ones you've applied to. */
import { first, type Params } from "@/lib/paging";

export const JOB_VIEWS = ["all", "applied"] as const;
export type JobView = (typeof JOB_VIEWS)[number];

/** ?view= → a view; anything but "applied" is the all-jobs feed. */
export const parseJobView = (params: Params): JobView => (first(params.view) === "applied" ? "applied" : "all");

/** Link to a view. Switching views starts fresh: one feed's search and filters don't apply to the other. */
export const jobViewHref = (view: JobView) => (view === "applied" ? "/jobs?view=applied" : "/jobs");
