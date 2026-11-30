import type { Db } from "@/lib/db/client";
import { getSetting, setSetting } from "./settings";

const monthKey = (name: string, now: number) => {
  const d = new Date(now);
  return `quota:${name}:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export async function quotaUsed(db: Db, name: string, now: number = Date.now()): Promise<number> {
  return Number((await getSetting(db, monthKey(name, now))) ?? 0);
}

/** Count one request against this calendar month's limit; false (and nothing counted) once it's used up. */
export async function takeQuota(db: Db, name: string, monthlyLimit: number, now: number = Date.now()): Promise<boolean> {
  const used = await quotaUsed(db, name, now);
  if (used >= monthlyLimit) return false;
  await setSetting(db, monthKey(name, now), String(used + 1));
  return true;
}
