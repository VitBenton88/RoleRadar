import { createHash } from "node:crypto";
import type { JobAts, LocClass } from "@/lib/db/schema";

export type NormalizedJob = {
  source: string;
  company: string;
  title: string;
  locationText: string;
  remote: boolean;
  description: string;
  applyUrl: string;
  ats: JobAts;
  postedAt: number | null;
  companySlug?: string;
  /** Other places to apply (aggregators list several); used to discover company job boards. */
  altApplyUrls?: string[];
};

const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/\bsr\.?(?=\s|$)/g, "senior")
    .replace(/\bjr\.?(?=\s|$)/g, "junior")
    .replace(/\s+/g, " ")
    .trim();

/** "Acme, Inc." / "Acme (YC W22)" / "acme llc" → "acme". */
export function normalizeCompany(name: string): string {
  return clean(name)
    .replace(/\([^)]*\)/g, " ")
    .replace(/[.,]/g, " ")
    .replace(/\b(?:inc|llc|ltd|corp|corporation|co|gmbh|plc)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Identity of a role across polls and sources: company + title + location class.
 * The location class (not the raw text) is used so "USA" on one board and "Remote - US"
 * on another, or an edited location string, still match.
 */
export function dedupeHash(j: Pick<NormalizedJob, "company" | "title"> & { locClass: LocClass }): string {
  return createHash("sha1")
    .update([normalizeCompany(j.company), clean(j.title), j.locClass].join("|"))
    .digest("hex");
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** Plain text from HTML that may itself be entity-escaped (Greenhouse returns `&lt;p&gt;`). */
export function htmlToText(html: string): string {
  let s = html;
  // Decode until stable so double-escaped content (&amp;lt;) unwraps fully.
  for (let i = 0; i < 3 && /&[#a-z0-9]+;/i.test(s); i++) {
    const next = decodeEntities(s);
    if (next === s) break;
    s = next;
    if (/<[a-z/]/i.test(s)) break; // markup revealed; finish decoding after stripping
  }
  return decodeEntities(s.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}
