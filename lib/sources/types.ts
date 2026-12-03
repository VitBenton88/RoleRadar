import { errorMessage } from "@/lib/errors";
import type { AtsName } from "@/lib/db/schema";
import type { NormalizedJob } from "@/lib/pipeline/normalize";

export type FetchFn = typeof fetch;

/** A source polled per company (one board per company slug). */
export interface CompanySource {
  name: AtsName;
  fetchCompany(slug: string, companyName: string, fetchFn?: FetchFn): Promise<NormalizedJob[]>;
}

/** A field from an external API as a trimmed string: "" when it's missing, null or not a string. */
export const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** The object entries of an external API list, skipping nulls and junk; [] if it isn't a list. */
export function items<T extends object>(v: unknown): T[] {
  return Array.isArray(v) ? v.filter((x): x is T => typeof x === "object" && x !== null) : [];
}

/** A source that returns jobs across many companies in one call. */
export interface BoardSource {
  name: string;
  fetchAll(fetchFn?: FetchFn): Promise<NormalizedJob[]>;
  /** Extra facts for the run's activity entry, e.g. "172 requests left this month". */
  notes?(): Promise<string[]>;
}

/** A source failed partway; `jobs` holds what it fetched before the failure. */
export class PartialFetchError extends Error {
  constructor(
    message: string,
    readonly jobs: NormalizedJob[],
  ) {
    super(message);
  }
}

export class SourceError extends Error {
  constructor(
    readonly slug: string,
    readonly status: number | null,
    message?: string,
  ) {
    super(message ?? `${slug}: ${status === null ? "request failed" : `HTTP ${status}`}`);
    this.name = "SourceError";
  }
}

/** Big boards (e.g. Palantir on Lever, ~6 MB with full descriptions) need well over 15s. */
export const TIMEOUT_MS = 45_000;
const RETRY_DELAY_MS = 250;

class Retryable extends SourceError {}

/**
 * GET JSON with a timeout; any non-2xx or network failure becomes a SourceError.
 * Timeouts, cut-off downloads (invalid JSON) and 5xx are retried once; 4xx are not.
 */
export async function getJson<T>(
  url: string,
  slug: string,
  fetchFn: FetchFn = fetch,
  headers: Record<string, string> = {},
): Promise<T> {
  try {
    return await getJsonOnce<T>(url, slug, fetchFn, headers);
  } catch (err) {
    if (!(err instanceof Retryable)) throw err;
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    return getJsonOnce<T>(url, slug, fetchFn, headers);
  }
}

async function getJsonOnce<T>(url: string, slug: string, fetchFn: FetchFn, headers: Record<string, string>): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(url, {
      headers: { accept: "application/json", "user-agent": "RoleRadar/1.0", ...headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new Retryable(slug, null, `${slug}: ${errorMessage(err)}`);
  }
  if (res.status >= 500) throw new Retryable(slug, res.status);
  if (!res.ok) throw new SourceError(slug, res.status);
  try {
    return (await res.json()) as T;
  } catch {
    throw new Retryable(slug, res.status, `${slug}: invalid JSON`);
  }
}

export const toMs = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Date.parse(v);
  return Number.isFinite(n) ? n : null;
};

export const joinLocations = (parts: (string | null | undefined)[]): string =>
  [...new Set(parts.map((p) => p?.trim()).filter(Boolean))].join("; ");
