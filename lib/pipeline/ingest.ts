import type { Db } from "@/lib/db/client";
import { errorMessage } from "@/lib/errors";
import { GOV_SOURCE } from "@/lib/gov";
import { classifyJobLocation } from "@/lib/location";
import { listCompanies, markCompanyChecked } from "@/lib/repo/companies";
import { closeMissingJobs, upsertJobs } from "@/lib/repo/jobs";
import { recordRun, type RunResult } from "@/lib/repo/runs";
import { PartialFetchError, type BoardSource, type CompanySource, type FetchFn } from "@/lib/sources/types";
import { isRelevantFederalTitle, isRelevantTitle } from "@/lib/titles";
import { discoverCompanies } from "./discovery";
import { dedupeHash, fixMojibake, type ClassifiedJob, type NormalizedJob } from "./normalize";

export type IngestOptions = { fetchFn?: FetchFn; now?: number };

/** How many company boards are fetched at once. */
const COMPANY_FETCH_CONCURRENCY = 5;

/** Only web links: a feed could hand us javascript: or data: URLs for the Apply button. */
function isWebUrl(u: string): boolean {
  try {
    const { protocol } = new URL(u);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/** Some feeds send UTF-8 that was misread on their side ("â€“"); repair the text fields. */
function repairText(j: NormalizedJob): NormalizedJob {
  return {
    ...j,
    title: fixMojibake(j.title),
    company: fixMojibake(j.company),
    locationText: fixMojibake(j.locationText),
    description: fixMojibake(j.description),
  };
}

/** Repair, then keep relevant titles with web links in a location we want, each with its location class. */
export function filterJobs(jobs: NormalizedJob[]): ClassifiedJob[] {
  return jobs.map(repairText).flatMap((j) => {
    const relevant = j.source === GOV_SOURCE ? isRelevantFederalTitle(j.title) : isRelevantTitle(j.title);
    if (!relevant || !isWebUrl(j.applyUrl)) return [];
    const locClass = classifyJobLocation(j.locationText, j.remote, j.title);
    if (locClass === "reject") return [];
    const altApplyUrls = j.altApplyUrls?.filter(isWebUrl);
    return [{ ...j, locClass, ...(altApplyUrls && { altApplyUrls }) }];
  });
}

/** Poll every active company on one ATS. A failing company is logged and skipped. */
export async function ingestCompanySource(db: Db, src: CompanySource, opts: IngestOptions = {}): Promise<RunResult> {
  const clock = () => opts.now ?? Date.now();
  const startedAt = clock();
  const queue = await listCompanies(db, { ats: src.name, status: "active" });
  const result: RunResult = {
    source: src.name,
    companies: queue.length,
    fetched: 0,
    kept: 0,
    inserted: 0,
    closed: 0,
    errors: [],
  };

  const drainQueue = async () => {
    for (;;) {
      const company = queue.shift();
      if (!company) return;
      try {
        const jobs = await src.fetchCompany(company.slug, company.name, opts.fetchFn);
        const kept = filterJobs(jobs).map((j) => ({ ...j, companyId: company.id }));
        const { inserted } = await upsertJobs(db, kept, opts.now);
        result.inserted += inserted;
        // A board lists every open role, so anything we had that's gone has closed.
        // An empty board is more likely a glitch than every role closing at once: skip it.
        if (jobs.length > 0) result.closed += await closeMissingJobs(db, company.id, kept.map(dedupeHash));
        result.fetched += jobs.length;
        result.kept += kept.length;
        await markCompanyChecked(db, company.id, clock(), kept.length > 0);
      } catch (err) {
        const msg = errorMessage(err);
        result.errors.push(msg.startsWith(`${company.slug}:`) ? msg : `${company.slug}: ${msg}`);
      }
    }
  };
  await Promise.all(Array.from({ length: COMPANY_FETCH_CONCURRENCY }, drainQueue));

  await recordRun(db, result, startedAt, clock());
  return result;
}

/** A board's jobs. A source that failed partway still gives what it fetched, and its error goes in `errors`. */
async function fetchBoard(src: BoardSource, fetchFn: FetchFn | undefined, errors: string[]): Promise<NormalizedJob[]> {
  try {
    return await src.fetchAll(fetchFn);
  } catch (err) {
    if (!(err instanceof PartialFetchError)) throw err;
    errors.push(err.message);
    return err.jobs;
  }
}

/** Poll a cross-company board. A failure is logged in the run, never thrown. */
export async function ingestBoardSource(db: Db, src: BoardSource, opts: IngestOptions = {}): Promise<RunResult> {
  const clock = () => opts.now ?? Date.now();
  const startedAt = clock();
  const result: RunResult = { source: src.name, fetched: 0, kept: 0, inserted: 0, closed: 0, errors: [] };
  try {
    const jobs = await fetchBoard(src, opts.fetchFn, result.errors);
    const kept = filterJobs(jobs);
    result.inserted = (await upsertJobs(db, kept, opts.now)).inserted;
    result.fetched = jobs.length;
    result.kept = kept.length;
    // A matched job that links to a company's own job board: watch that company directly from now on.
    const links = kept.flatMap((j) => [j.applyUrl, ...(j.altApplyUrls ?? [])].map((applyUrl) => ({ company: j.company, applyUrl })));
    const discovered = await discoverCompanies(db, links, src.name);
    if (discovered.length) result.discovered = discovered;
  } catch (err) {
    result.errors.push(errorMessage(err));
  }
  const notes = await src.notes?.().catch(() => []);
  if (notes?.length) result.notes = notes;
  await recordRun(db, result, startedAt, clock());
  return result;
}
