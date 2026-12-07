import type { LocClass } from "@/lib/db/schema";

/** Cities in Miami-Dade, Broward and Palm Beach counties. */
const SOUTH_FLORIDA_CITIES = [
  "miami", "miami beach", "doral", "hialeah", "coral gables", "homestead", "aventura", "kendall",
  "miami gardens", "north miami", "fort lauderdale", "ft\\.? lauderdale", "hollywood", "pembroke pines",
  "miramar", "plantation", "sunrise", "davie", "weston", "coral springs", "pompano beach",
  "deerfield beach", "dania beach", "west palm beach", "boca raton", "delray beach", "boynton beach",
  "jupiter", "palm beach gardens", "palm beach", "wellington", "lake worth", "boca", "brickell", "wynwood",
];
const OTHER_US_STATES = [
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware", "georgia",
  "hawaii", "idaho", "illinois", "indiana", "iowa", "kansas", "kentucky", "louisiana", "maine", "maryland",
  "massachusetts", "michigan", "minnesota", "mississippi", "missouri", "montana", "nebraska", "nevada",
  "new hampshire", "new jersey", "new mexico", "new york", "north carolina", "north dakota", "ohio", "oklahoma",
  "oregon", "pennsylvania", "rhode island", "south carolina", "south dakota", "tennessee", "texas", "utah",
  "vermont", "virginia", "washington", "west virginia", "wisconsin", "wyoming",
];

const CITY_RE = new RegExp(`\\b(?:${SOUTH_FLORIDA_CITIES.join("|")})\\b`);
const COUNTY_RE = /\b(?:miami-dade|broward|palm beach county|south florida|greater miami)\b/;
const OTHER_STATE_RE = new RegExp(`\\b(?:${OTHER_US_STATES.join("|")})\\b`);
const STATE_CODE_RE = /,\s*([A-Z]{2})\b/;

const REMOTE_RE = /\b(?:remote|anywhere|distributed|work from home|wfh)\b/;
const US_RE = /\b(?:us|usa|u\.s\.a?\.?|united states|north america|americas)(?![a-z])/;
const NON_US_RE =
  /\b(?:emea|europe|eu|uk|united kingdom|england|latam|latin america|apac|asia|canada|india|germany|mexico|brazil|argentina|colombia|poland|spain|portugal|france|netherlands|ireland|australia|philippines|ukraine|romania|japan|singapore|china|korea|israel|saudi arabia|uae|greece|turkey|italy|sweden|norway|denmark|finland|switzerland|austria|belgium|czechia|hungary|bulgaria|serbia|croatia|lithuania|latvia|estonia|egypt|nigeria|kenya|south africa|pakistan|vietnam|indonesia|malaysia|chile|peru|costa rica|uruguay|new zealand|london|berlin|toronto|vancouver|montreal|bangalore|bengaluru|dublin|tokyo|cet|cest|gmt|bst|eet|wet)\b/;

/** The US named in a job title. Not "Americas": in a title that often means Latin American hiring. */
const TITLE_US_RE = /\b(?:us|usa|u\.s\.a?\.?|united states|north america)(?![a-z])/;

/** Words that describe how you work, not where. */
const MODE_WORDS = new Set([
  "remote", "onsite", "on-site", "hybrid", "in-office", "in", "office", "fully", "first", "only",
  "anywhere", "distributed", "wfh", "-",
]);
/** A bare US country tag ("USA", "United States"). */
const US_TAG_RE = /^(?:united states|usa|us|u\.s\.?|north america|americas)$/;
/** Florida (and maybe the country) with no city: could be South Florida or not. */
const FLORIDA_ONLY_RE = /^(?:\s|florida|fl|united states|usa|us)*$/;
/** Text that names no concrete place, so rules alone can't rule it in or out. */
const PLACELESS_RE =
  /^(?:n\/a|na|tbd|various|flexible|global|worldwide|multiple locations?|hybrid|onsite|on-site|in-office|united states|usa|us|u\.s\.?|north america|americas)$/;

const RANK: Record<LocClass, number> = { south_florida: 3, remote_us: 2, unknown: 1, reject: 0 };

/** Lowercase, drop parentheticals and punctuation: "HYBRID (2 days/week)" → "hybrid". */
const bare = (part: string) =>
  part
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z/.\- ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function isSouthFlorida(part: string): boolean {
  const lower = part.toLowerCase();
  if (COUNTY_RE.test(lower)) return true;
  if (!CITY_RE.test(lower) || NON_US_RE.test(lower) || OTHER_STATE_RE.test(lower)) return false;
  const code = part.match(STATE_CODE_RE)?.[1];
  return !code || code === "FL";
}

/** Only work-mode words ("Fully remote", "HYBRID (3 days)"), no place at all. */
function isModeOnly(part: string): boolean {
  const lower = part.toLowerCase();
  return !US_RE.test(lower) && !NON_US_RE.test(lower) && bare(part).split(" ").every((w) => MODE_WORDS.has(w));
}

/**
 * @param remoteFlag the posting (or a work-mode part next to this one) says remote
 * @param anyRemote some part of the location text says remote, so a bare "US" tag means remote-US
 */
function classifyPart(part: string, remoteFlag: boolean, anyRemote: boolean): LocClass {
  if (isSouthFlorida(part)) return "south_florida";
  if (anyRemote && US_TAG_RE.test(bare(part))) return "remote_us";
  const lower = part.toLowerCase();
  if (remoteFlag || REMOTE_RE.test(lower)) {
    if (US_RE.test(lower)) return "remote_us";
    if (NON_US_RE.test(lower)) return "reject";
    if (STATE_CODE_RE.test(part) || OTHER_STATE_RE.test(lower) || /\b(?:fl|florida)\b/.test(lower)) return "remote_us";
    // Remote somewhere we can't confirm is in the US, or nowhere at all ("Anywhere", "Fully remote"):
    // those are often worldwide or nearshore hiring.
    return "unknown";
  }
  if (PLACELESS_RE.test(bare(part)) || FLORIDA_ONLY_RE.test(bare(part))) return "unknown";
  return "reject"; // a named onsite/hybrid place outside the tri-county area
}

/**
 * Classify a job's location text. Multi-location strings ("NYC; Remote - US") qualify
 * if any listed location is eligible. "unknown" means the LLM should decide.
 */
export function classifyLocation(text: string, remoteFlag = false): LocClass {
  const parts = text
    .split(/;|\||•|\n|\s+or\s+|\s+\/\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return "unknown";

  const isRemote = (p: string) => REMOTE_RE.test(p.toLowerCase());
  const anyRemote = remoteFlag || parts.some(isRemote);

  // "HYBRID" or "REMOTE" next to real places modifies those places instead of standing alone.
  // Country tags like "United States" are kept: in "Remote - Canada; United States" they are the eligible part.
  const modes = parts.filter(isModeOnly);
  const places = parts.filter((p) => !modes.includes(p));
  const modesApplyToPlaces = places.length > 0 && modes.length > 0;
  const toClassify = modesApplyToPlaces ? places : parts;
  const remote = remoteFlag || (modesApplyToPlaces && modes.some(isRemote));

  return toClassify
    .map((p) => classifyPart(p, remote, anyRemote))
    .reduce((best, c) => (RANK[c] > RANK[best] ? c : best), "reject" as LocClass);
}

/**
 * Like classifyLocation, but when the location names no place ("Anywhere", "Remote", or nothing), the title
 * decides: the US there ("(US Remote)") makes a remote job remote US, and a non-US region ("Frontend Developer – LatAm",
 * "(Greece, remote)") rejects it. Aggregators often put the real region only in the title; with neither, a
 * place-less job stays "unknown" for the LLM to decide.
 */
export function classifyJobLocation(locationText: string, remote: boolean, title: string): LocClass {
  const byLocationText = classifyLocation(locationText, remote);
  if (byLocationText !== "remote_us" && byLocationText !== "unknown") return byLocationText;
  const placeless = !locationText.trim() || isModeOnly(locationText);
  if (!placeless) return byLocationText;
  const t = title.toLowerCase();
  const remoteJob = remote || REMOTE_RE.test(locationText.toLowerCase());
  if (remoteJob && TITLE_US_RE.test(t)) return "remote_us"; // "Senior Frontend Engineer (US Remote)"
  return NON_US_RE.test(t) && !US_RE.test(t) ? "reject" : byLocationText;
}
