import { errorMessage } from "@/lib/errors";
import type { FetchFn } from "./types";

// HTTP for the source adapters: JSON GETs with a timeout and one retry, and the error every source failure becomes.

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
