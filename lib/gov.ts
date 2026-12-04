/** The federal jobs source (USAJOBS): what the Settings toggle turns on and off, and the federal title rule applies to. */
export const GOV_SOURCE = "usajobs";

/** Job boards run by or for government employers that aren't on a .gov domain. */
const GOV_BOARDS = new Set(["governmentjobs.com", "jobs.myflorida.com", "usajobs.gov"]);

function host(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** A government job: from USAJOBS (directly or via JSearch), or applied for on a government site. */
export function isGovJob(job: { sources: string[]; applyUrl: string }): boolean {
  if (job.sources.some((s) => /^(?:jsearch\/)?usajobs$/i.test(s))) return true;
  const h = host(job.applyUrl);
  return h !== null && (/\.(?:gov|mil)$/.test(h) || GOV_BOARDS.has(h));
}
