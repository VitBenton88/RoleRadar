import { errorMessage } from "@/lib/errors";
import { GOV_SOURCE } from "@/lib/gov";
import type { NormalizedJob } from "@/lib/pipeline/normalize";
import { getJson, SourceError } from "./http";
import { items, joinLocations, obj, PartialFetchError, str, toMs, type BoardSource, type FetchFn } from "./types";

/** Federal jobs from the official USAJOBS API (https://developer.usajobs.gov). */
const ENDPOINT = "https://data.usajobs.gov/api/search";

export type UsajobsQuery = { label: string; params: Record<string, string>; remote: boolean };

const PAGE_SIZE = 500; // the API's maximum
/** 2210 is the IT Management series, where federal developer jobs ("IT Specialist (APPSW)") are posted. */
const COMMON = { JobCategoryCode: "2210", DatePosted: "14", ResultsPerPage: String(PAGE_SIZE), Fields: "Full" };
/** A search with more results than this many pages is cut short (1,500 postings is far beyond a normal 14 days). */
const MAX_PAGES = 3;

/**
 * One request each (more if a search has over 500 results), once a day. The API documents no remote flag on results, so a posting found by the
 * RemoteIndicator search is marked remote; the radius around Miami covers Broward and Palm Beach.
 */
export const USAJOBS_QUERIES: UsajobsQuery[] = [
  { label: "remote", params: { ...COMMON, RemoteIndicator: "True" }, remote: true },
  { label: "South Florida", params: { ...COMMON, LocationName: "Miami, Florida", Radius: "75" }, remote: false },
];

type Descriptor = {
  PositionTitle?: unknown;
  PositionURI?: unknown;
  PositionLocationDisplay?: unknown;
  PositionLocation?: unknown;
  OrganizationName?: unknown;
  DepartmentName?: unknown;
  PublicationStartDate?: unknown;
  QualificationSummary?: unknown;
  /** `{ Details: { JobSummary, MajorDuties } }` */
  UserArea?: unknown;
};

type SearchResponse = { SearchResult?: { SearchResultItems?: unknown; SearchResultCountAll?: unknown } | null } | null;

/** MajorDuties is documented as text but often arrives as a list. */
const textOrLines = (v: unknown): string =>
  Array.isArray(v) ? v.map(str).filter(Boolean).join("\n") : str(v);

function toJob(d: Descriptor, remote: boolean): NormalizedJob {
  const details = obj(obj(d.UserArea).Details);
  const locations = items<{ LocationName?: unknown }>(d.PositionLocation).map((l) => str(l.LocationName));
  return {
    source: GOV_SOURCE,
    ats: "other",
    company: str(d.OrganizationName) || str(d.DepartmentName),
    title: str(d.PositionTitle),
    locationText: joinLocations(locations) || str(d.PositionLocationDisplay),
    remote,
    description: [str(details.JobSummary), textOrLines(details.MajorDuties), str(d.QualificationSummary)]
      .filter(Boolean)
      .join("\n\n"),
    applyUrl: str(d.PositionURI),
    postedAt: toMs(d.PublicationStartDate),
  };
}

type FetchPage = (q: UsajobsQuery, page: number) => Promise<SearchResponse>;

/** One search's jobs, page by page; jobs from pages already read are kept by the caller if a later page fails. */
async function* searchJobs(q: UsajobsQuery, fetchPage: FetchPage): AsyncGenerator<NormalizedJob> {
  let lastPage = 1; // known once page 1 says how many results there are
  for (let page = 1; page <= lastPage; page++) {
    const result = (await fetchPage(q, page))?.SearchResult;
    if (page === 1) lastPage = Math.min(MAX_PAGES, Math.ceil(Number(result?.SearchResultCountAll) / PAGE_SIZE) || 1);
    for (const item of items<{ MatchedObjectDescriptor?: unknown }>(result?.SearchResultItems)) {
      yield toJob(obj(item.MatchedObjectDescriptor), q.remote);
    }
  }
}

export function createUsajobs({
  apiKey,
  email,
  queries = USAJOBS_QUERIES,
}: {
  apiKey: string | undefined;
  /** The email the key was registered with: USAJOBS requires it as the User-Agent. */
  email: string | undefined;
  queries?: UsajobsQuery[];
}): BoardSource {
  return {
    name: GOV_SOURCE,

    async fetchAll(fetchFn: FetchFn = fetch) {
      if (!apiKey || !email) {
        throw new SourceError("usajobs", null, "usajobs: USAJOBS_API_KEY / USAJOBS_EMAIL not set in .env.local");
      }
      const headers = { "authorization-key": apiKey, "user-agent": email };
      const fetchPage: FetchPage = (q, page) => {
        const params = new URLSearchParams(q.params);
        if (page > 1) params.set("Page", String(page));
        return getJson<SearchResponse>(`${ENDPOINT}?${params}`, "usajobs", fetchFn, headers);
      };
      const jobs: NormalizedJob[] = [];
      const seen = new Set<string>();
      const errors: unknown[] = [];
      // Each search on its own: one failing (e.g. the remote search) mustn't cost the other's jobs.
      for (const q of queries) {
        try {
          for await (const job of searchJobs(q, fetchPage)) {
            // No link: nothing to apply to or dedupe by. Both searches can return the same posting;
            // the remote search runs first, so its flag wins.
            if (!job.applyUrl || seen.has(job.applyUrl)) continue;
            seen.add(job.applyUrl);
            jobs.push(job);
          }
        } catch (err) {
          errors.push(err);
        }
      }
      if (errors.length) {
        if (!jobs.length) throw errors[0];
        throw new PartialFetchError(errors.map(errorMessage).join("; "), jobs);
      }
      return jobs;
    },
  };
}
