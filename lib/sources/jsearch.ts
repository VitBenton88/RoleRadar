import { errorMessage } from "@/lib/errors";
import type { Db } from "@/lib/db/client";
import type { NormalizedJob } from "@/lib/pipeline/normalize";
import { quotaUsed, takeQuota } from "@/lib/repo/quota";
import { getSetting, setSetting } from "@/lib/repo/settings";
import { items, PartialFetchError, SourceError, str, TIMEOUT_MS, type BoardSource, type FetchFn } from "./types";

/** Google for Jobs via RapidAPI: LinkedIn, Indeed, Glassdoor, ZipRecruiter and more. */
const HOST = "jsearch.p.rapidapi.com";
/** Free plan is 200/month; stay under it with margin. */
export const JSEARCH_MONTHLY_CAP = 190;
/** Stop when RapidAPI itself says this few are left (its month may not start on the 1st). */
const MIN_REMAINING = 10;
const REMAINING_KEY = "jsearch:remaining";
const RESET_KEY = "jsearch:resetAt";

export type JsearchQuery = { query: string; remote?: boolean; datePosted?: "today" | "3days" | "week" | "month" };

/**
 * One request each, once a day: ~155 requests/month. Local searches use the broad
 * "software developer" (the title filter narrows it) and a week's window: narrower
 * local queries returned nothing.
 */
export const JSEARCH_QUERIES: JsearchQuery[] = [
  { query: "frontend developer", remote: true },
  { query: "full stack developer", remote: true },
  { query: "react OR vue developer", remote: true },
  { query: "software developer in Miami, FL", datePosted: "week" },
  { query: "software developer in West Palm Beach, FL", datePosted: "week" },
];

type JsearchJob = {
  job_title?: string | null;
  employer_name?: string | null;
  job_publisher?: string;
  job_apply_link?: string | null;
  apply_options?: { apply_link?: string | null; publisher?: string }[] | null;
  job_description?: string;
  job_is_remote?: boolean;
  job_posted_at_timestamp?: number | null;
  job_location?: string | null;
  job_city?: string | null;
  job_state?: string | null;
};

function toJob(j: JsearchJob): NormalizedJob {
  return {
    source: `jsearch/${j.job_publisher || "web"}`,
    ats: "other",
    company: str(j.employer_name),
    title: str(j.job_title),
    locationText: j.job_location || [j.job_city, j.job_state].filter(Boolean).join(", "),
    remote: j.job_is_remote === true,
    description: j.job_description ?? "",
    applyUrl: str(j.job_apply_link),
    altApplyUrls: items<{ apply_link?: unknown }>(j.apply_options)
      .map((o) => str(o.apply_link))
      .filter((u) => u && u !== str(j.job_apply_link)),
    postedAt: j.job_posted_at_timestamp ? j.job_posted_at_timestamp * 1000 : null,
  };
}

export function createJsearch(
  db: Db,
  { apiKey, queries = JSEARCH_QUERIES }: { apiKey: string | undefined; queries?: JsearchQuery[] },
): BoardSource {
  return {
    name: "jsearch",

    async fetchAll(fetchFn: FetchFn = fetch) {
      if (!apiKey) throw new SourceError("jsearch", null, "jsearch: RAPIDAPI_KEY is not set in .env.local");
      const key = apiKey; // a const, so it stays a string inside search() below
      const jobs: NormalizedJob[] = [];
      try {
        for (const q of queries) jobs.push(...(await search(q)));
      } catch (err) {
        // Earlier searches were already paid for: keep their results.
        if (jobs.length) throw new PartialFetchError(errorMessage(err), jobs);
        throw err;
      }
      return jobs;

      async function search(q: JsearchQuery): Promise<NormalizedJob[]> {
        const storedRemaining = await getSetting(db, REMAINING_KEY);
        const resetAt = Number(await getSetting(db, RESET_KEY));
        const remaining = Number(storedRemaining);
        const stillCounting = !resetAt || Date.now() < resetAt; // after RapidAPI's reset the old count is stale
        if (storedRemaining !== null && remaining < MIN_REMAINING && stillCounting) {
          throw new SourceError("jsearch", null, `jsearch: only ${remaining} requests left on RapidAPI; pausing until it resets`);
        }
        if (!(await takeQuota(db, "jsearch", JSEARCH_MONTHLY_CAP))) {
          throw new SourceError("jsearch", null, `jsearch: reached the monthly limit of ${JSEARCH_MONTHLY_CAP} requests; resumes next month`);
        }

        const params = new URLSearchParams({ query: q.query, page: "1", num_pages: "1", country: "us", date_posted: q.datePosted ?? "3days" });
        if (q.remote) params.set("work_from_home", "true");
        let res: Response;
        try {
          res = await fetchFn(`https://${HOST}/search-v2?${params}`, {
            headers: { "x-rapidapi-key": key, "x-rapidapi-host": HOST },
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
        } catch (err) {
          throw new SourceError("jsearch", null, `jsearch: ${errorMessage(err)}`);
        }
        const headerRemaining = res.headers.get("x-ratelimit-requests-remaining");
        if (headerRemaining !== null) await setSetting(db, REMAINING_KEY, headerRemaining);
        const resetIn = Number(res.headers.get("x-ratelimit-requests-reset"));
        if (resetIn > 0) await setSetting(db, RESET_KEY, String(Date.now() + resetIn * 1000));
        if (!res.ok) throw new SourceError("jsearch", res.status, `jsearch "${q.query}": HTTP ${res.status}`);
        let body: { data?: { jobs?: unknown } };
        try {
          body = await res.json();
        } catch {
          throw new SourceError("jsearch", res.status, `jsearch "${q.query}": invalid JSON in the response`);
        }
        return items<JsearchJob>(body.data?.jobs).map(toJob);
      }
    },

    async notes() {
      const left = await getSetting(db, REMAINING_KEY);
      const used = await quotaUsed(db, "jsearch");
      return [left !== null ? `${left} requests left this month` : `${used} requests used this month`];
    },
  };
}
