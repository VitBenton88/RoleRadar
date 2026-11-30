import type { LocClass } from "@/lib/db/schema";

export type { LocClass };

/** Cities in Miami-Dade, Broward and Palm Beach counties. */
const SOUTH_FLORIDA_CITIES = [
  "miami", "miami beach", "doral", "hialeah", "coral gables", "homestead", "aventura", "kendall",
  "miami gardens", "north miami", "fort lauderdale", "ft\\.? lauderdale", "hollywood", "pembroke pines",
  "miramar", "plantation", "sunrise", "davie", "weston", "coral springs", "pompano beach",
  "deerfield beach", "dania beach", "west palm beach", "boca raton", "delray beach", "boynton beach",
  "jupiter", "palm beach gardens", "palm beach", "wellington", "lake worth",
];
const CITY_RE = new RegExp(`\\b(?:${SOUTH_FLORIDA_CITIES.join("|")})\\b`);
const COUNTY_RE = /\b(?:miami-dade|broward|palm beach county)\b/;
const STATE_CODE_RE = /,\s*([A-Z]{2})\b/;
const FLORIDA_RE = /\b(?:fl|florida)\b/;

const REMOTE_RE = /\b(?:remote|anywhere|distributed|work from home|wfh)\b/;
const US_RE = /\b(?:us|usa|u\.s\.a?\.?|united states|north america|americas)(?![a-z])/;
const NON_US_RE =
  /\b(?:emea|europe|eu|uk|united kingdom|england|latam|latin america|apac|asia|canada|india|germany|mexico|brazil|argentina|colombia|poland|spain|portugal|france|netherlands|ireland|australia|philippines|ukraine|romania|london|berlin|toronto|vancouver|montreal|bangalore|bengaluru|cet|cest|gmt|bst|eet|wet)\b/;
const MODE_RE = /\b(?:remote|onsite|on-site|hybrid|in-office|in office)\b/;

const RANK: Record<LocClass, number> = { south_florida: 3, remote_us: 2, unknown: 1, reject: 0 };

function classifyPart(part: string, remoteFlag: boolean): LocClass {
  const lower = part.toLowerCase();
  const state = part.match(STATE_CODE_RE)?.[1];

  if (COUNTY_RE.test(lower)) return "south_florida";
  if (CITY_RE.test(lower) && (!state || state === "FL") && !NON_US_RE.test(lower)) return "south_florida";

  const remote = remoteFlag || REMOTE_RE.test(lower);
  if (US_RE.test(lower)) return remote ? "remote_us" : "unknown";
  if (NON_US_RE.test(lower)) return "reject";
  if (state || FLORIDA_RE.test(lower)) return remote ? "remote_us" : "reject";
  if (remote) return "remote_us";
  return "unknown";
}

function hasPlace(part: string): boolean {
  const lower = part.toLowerCase();
  return (
    COUNTY_RE.test(lower) ||
    CITY_RE.test(lower) ||
    US_RE.test(lower) ||
    NON_US_RE.test(lower) ||
    FLORIDA_RE.test(lower) ||
    STATE_CODE_RE.test(part)
  );
}

/**
 * Classify a job's location text. Multi-location strings ("NYC; Remote - US") qualify
 * if any listed location is eligible. "unknown" means a human or the LLM should decide.
 */
export function classifyLocation(text: string, remoteFlag = false): LocClass {
  let parts = text
    .split(/;|\||\n|\s+or\s+|\s+\/\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return "unknown";

  // A bare work-mode part ("HYBRID", "REMOTE") modifies the place parts instead of standing alone.
  const modeOnly = parts.filter((p) => !hasPlace(p) && MODE_RE.test(p.toLowerCase()));
  const places = parts.filter((p) => !modeOnly.includes(p));
  if (places.length > 0 && modeOnly.length > 0) {
    remoteFlag ||= modeOnly.some((p) => REMOTE_RE.test(p.toLowerCase()));
    parts = places;
  }

  return parts
    .map((p) => classifyPart(p, remoteFlag))
    .reduce((best, c) => (RANK[c] > RANK[best] ? c : best), "reject" as LocClass);
}
