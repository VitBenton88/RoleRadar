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
  /** Other places to apply (aggregators list several); used to discover company job boards. */
  altApplyUrls?: string[];
};

/** A job that passed the title and location filters, with its location class. */
export type ClassifiedJob = NormalizedJob & { locClass: LocClass };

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

/** Enough for double-escaped text, with one pass to spare. */
const MAX_UNESCAPE_PASSES = 3;

/** Undo entity-escaping until the markup shows (Greenhouse returns `&lt;p&gt;`, sometimes double-escaped). */
function unescapeMarkup(html: string): string {
  let s = html;
  for (let i = 0; i < MAX_UNESCAPE_PASSES && /&[#a-z0-9]+;/i.test(s); i++) {
    const next = decodeEntities(s);
    if (next === s) break;
    s = next;
    if (/<[a-z/]/i.test(s)) break; // markup revealed; finish decoding after stripping
  }
  return s;
}

/** Plain text on one line, from HTML that may itself be entity-escaped. */
export function htmlToText(html: string): string {
  return decodeEntities(unescapeMarkup(html).replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

const BLOCK_TAG = /<\/?(?:p|div|ul|ol|h[1-6]|section|blockquote|table|tr)\b[^>]*>/gi;

/** Plain text that keeps paragraphs (blank line), line breaks and list items ("• "), for job descriptions. */
export function htmlToBlocks(html: string): string {
  const marked = unescapeMarkup(html)
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(BLOCK_TAG, "\n\n")
    .replace(/<[^>]*>/g, " ");
  return decodeEntities(marked)
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Windows-1252 characters for bytes 0x80–0x9F, which is how they appear when UTF-8 is misread. */
const CP1252: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a,
  "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97,
  "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};
const CONT = `[\\u0080-\\u00BF${Object.keys(CP1252).join("")}]`;
/** A UTF-8 lead byte read as a Latin character, followed by the right number of continuation bytes. */
const MOJIBAKE = new RegExp(`[\\u00C2-\\u00DF]${CONT}|[\\u00E0-\\u00EF]${CONT}{2}|[\\u00F0-\\u00F4]${CONT}{3}`, "g");
const utf8 = new TextDecoder("utf-8", { fatal: true });

/** Repair text a feed sent as UTF-8 misread as Windows-1252 ("â€“" → "–", "Ã©" → "é"). Leaves valid text alone. */
export function fixMojibake(s: string): string {
  return s.replace(MOJIBAKE, (seq) => {
    const bytes = [...seq].map((ch) => CP1252[ch] ?? ch.codePointAt(0)!);
    try {
      return utf8.decode(Uint8Array.from(bytes));
    } catch {
      return seq;
    }
  });
}

const BULLET_ONLY = /^[•·▪●◦*-](?:\s*[•·▪●◦*])?$/; // "•", "-", or a doubled marker like "• *"
const BULLET_ITEM = /^[•·▪●◦*-]\s/;

/**
 * Description text for reading: feeds often put a bullet on its own line with blank lines after it
 * ("•\n\nBuild UIs."). Join each bullet to its text, keep list items together, and cap blank lines at one.
 */
export function tidyDescription(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim());
  const joined: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (BULLET_ONLY.test(line)) {
      let next = i + 1;
      while (next < lines.length && !lines[next]) next++;
      if (next >= lines.length) continue;
      line = `• ${lines[next]}`;
      i = next;
    }
    joined.push(line);
  }
  const out: string[] = [];
  joined.forEach((line, i) => {
    if (!line) {
      const prev = out.findLast((l) => l);
      const next = joined.slice(i + 1).find((l) => l);
      if (prev && next && BULLET_ITEM.test(prev) && BULLET_ITEM.test(next)) return; // no gaps inside a list
    }
    out.push(line);
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * The start of a description for a preview: tidied, then cut to at most `max` characters (the "…" included) at a
 * paragraph break if one falls in the last third, otherwise at a word boundary.
 */
export function excerpt(text: string, max = 800): { text: string; truncated: boolean } {
  const tidy = tidyDescription(text);
  if (tidy.length <= max) return { text: tidy, truncated: false };
  const head = tidy.slice(0, max - 1);
  const para = head.lastIndexOf("\n\n");
  const word = head.search(/\s\S*$/);
  const cut = para >= (max * 2) / 3 ? para : word > 0 ? word : head.length;
  return { text: `${head.slice(0, cut).trimEnd()}…`, truncated: true };
}
