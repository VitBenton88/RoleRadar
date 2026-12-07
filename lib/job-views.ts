/** The Jobs page's two feeds, chosen by ?view=: the jobs you've applied to (the default), or every job that passed the filters. */
import { first, type Params } from "@/lib/paging";

/** In tab order: Applied first, as it's the default. */
export const JOB_VIEWS = ["applied", "all"] as const;
export type JobView = (typeof JOB_VIEWS)[number];

/** ?view= → a view; anything but "all" is the applied feed. */
export const parseJobView = (params: Params): JobView => (first(params.view) === "all" ? "all" : "applied");

/** Link to a view. Switching views starts fresh: one feed's search and filters don't apply to the other. */
export const jobViewHref = (view: JobView) => (view === "all" ? "/jobs?view=all" : "/jobs");
