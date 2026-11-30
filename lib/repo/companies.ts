import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { companies, type AtsName, type Company } from "@/lib/db/schema";

export type SeedCompany = { name: string; ats: AtsName; slug: string };

/** Insert-or-ignore; returns how many were new. */
export async function seedCompanies(db: Db, list: SeedCompany[], via = "seed"): Promise<number> {
  let added = 0;
  for (const c of list) {
    const res = await db
      .insert(companies)
      .values({ ...c, discoveredVia: via })
      .onConflictDoNothing({ target: [companies.ats, companies.slug] });
    added += res.rowsAffected;
  }
  return added;
}

export async function listCompanies(db: Db, filter: { ats?: AtsName; status?: Company["status"] } = {}): Promise<Company[]> {
  const where = [
    filter.ats ? eq(companies.ats, filter.ats) : undefined,
    filter.status ? eq(companies.status, filter.status) : undefined,
  ].filter(Boolean);
  return db.select().from(companies).where(and(...where)).orderBy(asc(companies.name));
}

export async function setCompanyStatus(db: Db, id: number, status: Company["status"]): Promise<void> {
  await db.update(companies).set({ status }).where(eq(companies.id, id));
}

export async function markCompanyChecked(db: Db, id: number, at: number, matched: boolean): Promise<void> {
  await db
    .update(companies)
    .set(matched ? { lastCheckedAt: at, lastMatchAt: at } : { lastCheckedAt: at })
    .where(eq(companies.id, id));
}
