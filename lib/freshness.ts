import { sql } from "drizzle-orm";
import { jobs } from "@/lib/db/schema";
import { DAY_MS } from "@/lib/time";

/** Postings older than this are left out of Top matches and never scored. */
export const FRESH_DAYS = 14;

export const freshSince = (now: number) => now - FRESH_DAYS * DAY_MS;

/** When the job was posted, or first seen if the feed gave no date. */
export const postedOrSeen = sql<number>`coalesce(${jobs.postedAt}, ${jobs.firstSeenAt})`;
