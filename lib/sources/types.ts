import type { AtsName } from "@/lib/db/schema";
import type { NormalizedJob } from "@/lib/pipeline/normalize";

export type FetchFn = typeof fetch;

/** A source polled per company (one board per company slug). */
export interface CompanySource {
  name: AtsName;
  fetchCompany(slug: string, companyName: string, fetchFn?: FetchFn): Promise<NormalizedJob[]>;
}

// Payloads from external APIs are untrusted: declare their fields `unknown` and read them through these helpers,
// so one posting with a wrongly typed field is read as missing instead of failing the whole batch.

/** A field as a trimmed string: "" when it's missing, null or not a string. */
export const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** A nested object's fields, or none when it's missing or not an object. */
export const obj = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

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

/** A time in milliseconds from a number of ms or a date string; null when it's missing or unreadable. */
export const toMs = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v ? Date.parse(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** A time in milliseconds from Unix seconds; null when it's missing, zero or not a number. */
export const fromUnixSeconds = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v * 1000 : null;

/** Distinct place names joined with "; ", skipping blanks and anything that isn't a string. */
export const joinLocations = (parts: unknown[]): string => [...new Set(parts.map(str).filter(Boolean))].join("; ");
