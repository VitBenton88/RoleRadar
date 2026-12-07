import type { Db } from "@/lib/db/client";
import type { AtsName } from "@/lib/db/schema";
import { seedCompanies } from "@/lib/repo/companies";

const SLUG = /^[A-Za-z0-9][\w.-]*$/;

/** Recognize a company's own job board from an apply link, e.g. jobs.lever.co/acme/… → lever/acme. */
export function parseAtsUrl(url: string): { ats: AtsName; slug: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const [first, second] = u.pathname.split("/").filter(Boolean);
  const pick = (ats: AtsName, slug: string | null | undefined) => (slug && SLUG.test(slug) ? { ats, slug } : null);

  if (host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io") {
    return first === "embed" ? pick("greenhouse", u.searchParams.get("for")) : pick("greenhouse", first);
  }
  if (host === "jobs.lever.co") return pick("lever", first);
  if (host === "jobs.ashbyhq.com") return pick("ashby", first);
  if (host === "apply.workable.com") {
    // apply.workable.com/<slug> or /<slug>/j/<id>; a bare /j/<id> link names no company.
    if (first === "j") return null;
    return !second || second === "j" ? pick("workable", first) : null;
  }
  return null;
}

/**
 * Add any company whose apply link points at its own Greenhouse/Lever/Ashby/Workable board,
 * so it gets polled directly from now on. Returns the names of companies that were new.
 */
export async function discoverCompanies(
  db: Db,
  jobs: { company: string; applyUrl: string }[],
  via: string,
): Promise<string[]> {
  const added: string[] = [];
  const seen = new Set<string>();
  for (const j of jobs) {
    const hit = parseAtsUrl(j.applyUrl);
    if (!hit || seen.has(`${hit.ats}/${hit.slug}`)) continue;
    seen.add(`${hit.ats}/${hit.slug}`);
    if (await seedCompanies(db, [{ name: j.company.trim(), ...hit }], via)) added.push(j.company.trim());
  }
  return added;
}
