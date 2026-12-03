import { errorMessage } from "@/lib/errors";
import type { NormalizedJob } from "@/lib/pipeline/normalize";
import { getJson, items, joinLocations, PartialFetchError, SourceError, str, toMs, type BoardSource, type FetchFn } from "./types";

/** Federal jobs from the official USAJOBS API (https://developer.usajobs.gov). */
const ENDPOINT = "https://data.usajobs.gov/api/search";

export type UsajobsQuery = { label: string; params: Record<string, string>; remote: boolean };

/** 2210 is the IT Management series, where federal developer jobs ("IT Specialist (APPSW)") are posted. */
const COMMON = { JobCategoryCode: "2210", DatePosted: "14", ResultsPerPage: "500", Fields: "Full" };

/**
 * One request each, once a day. The API documents no remote flag on results, so a posting found by the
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
  UserArea?: { Details?: { JobSummary?: unknown; MajorDuties?: unknown } | null } | null;
};

type SearchResponse = { SearchResult?: { SearchResultItems?: unknown } | null };

/** MajorDuties is documented as text but often arrives as a list. */
const textOrLines = (v: unknown): string =>
  Array.isArray(v) ? v.map(str).filter(Boolean).join("\n") : str(v);

function toJob(d: Descriptor, remote: boolean): NormalizedJob {
  const details = d.UserArea?.Details ?? {};
  const locations = items<{ LocationName?: unknown }>(d.PositionLocation).map((l) => str(l.LocationName));
  return {
    source: "usajobs",
    ats: "other",
    company: str(d.OrganizationName) || str(d.DepartmentName),
    title: str(d.PositionTitle),
    locationText: joinLocations(locations) || str(d.PositionLocationDisplay),
    remote,
    description: [str(details.JobSummary), textOrLines(details.MajorDuties), str(d.QualificationSummary)]
      .filter(Boolean)
      .join("\n\n"),
    applyUrl: str(d.PositionURI),
    postedAt: toMs(str(d.PublicationStartDate)),
  };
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
    name: "usajobs",

    async fetchAll(fetchFn: FetchFn = fetch) {
      if (!apiKey || !email) {
        throw new SourceError("usajobs", null, "usajobs: USAJOBS_API_KEY / USAJOBS_EMAIL not set in .env.local");
      }
      const headers = { "authorization-key": apiKey, "user-agent": email };
      const jobs: NormalizedJob[] = [];
      const seen = new Set<string>();
      try {
        for (const q of queries) {
          const data = await getJson<SearchResponse>(`${ENDPOINT}?${new URLSearchParams(q.params)}`, "usajobs", fetchFn, headers);
          for (const item of items<{ MatchedObjectDescriptor?: Descriptor | null }>(data.SearchResult?.SearchResultItems)) {
            const job = toJob(item.MatchedObjectDescriptor ?? {}, q.remote);
            // No link: nothing to apply to or dedupe by. Both searches can return the same posting;
            // the remote search runs first, so its flag wins.
            if (!job.applyUrl || seen.has(job.applyUrl)) continue;
            seen.add(job.applyUrl);
            jobs.push(job);
          }
        }
      } catch (err) {
        if (jobs.length) throw new PartialFetchError(errorMessage(err), jobs);
        throw err;
      }
      return jobs;
    },
  };
}
