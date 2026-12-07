import { count, desc, inArray, lt } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { events, type ActivityEvent, type EventKind, type EventLevel } from "@/lib/db/schema";
import { DAY_MS } from "@/lib/freshness";
import { getSetting, setSetting } from "./settings";

export const EVENT_RETENTION_DAYS = 30;
/** The worker writes a heartbeat every minute; silence longer than this means it's not running. */
export const HEARTBEAT_STALE_MS = 3 * 60_000;
const HEARTBEAT_KEY = "workerHeartbeatAt";

export type NewEvent = { kind: EventKind; level: EventLevel; message: string; source?: string | null };

export async function logEvent(db: Db, e: NewEvent, at: number = Date.now()): Promise<void> {
  await db.insert(events).values({ ...e, source: e.source ?? null, at });
}

const problems = (problemsOnly?: boolean) => (problemsOnly ? inArray(events.level, ["warn", "error"]) : undefined);

export async function listEvents(
  db: Db,
  opts: { problemsOnly?: boolean; limit?: number; offset?: number } = {},
): Promise<ActivityEvent[]> {
  return db
    .select()
    .from(events)
    .where(problems(opts.problemsOnly))
    .orderBy(desc(events.at), desc(events.id))
    .limit(opts.limit ?? 500)
    .offset(opts.offset ?? 0);
}

export async function countEvents(db: Db, opts: { problemsOnly?: boolean } = {}): Promise<number> {
  const [row] = await db.select({ n: count() }).from(events).where(problems(opts.problemsOnly));
  return row.n;
}

/** Turn a ?page= value into a valid page (1-based, clamped to the last page) and its row offset. */
export function pageInfo(raw: string | undefined, total: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const asked = Number.parseInt(raw ?? "", 10);
  const page = Number.isFinite(asked) && asked >= 1 ? Math.min(asked, pages) : 1;
  return { page, pages, offset: (page - 1) * pageSize };
}

/** Delete events older than the retention window; returns how many were removed. */
export async function pruneEvents(db: Db, now: number = Date.now()): Promise<number> {
  const res = await db.delete(events).where(lt(events.at, now - EVENT_RETENTION_DAYS * DAY_MS));
  return res.rowsAffected;
}

export async function recordHeartbeat(db: Db, at: number = Date.now()): Promise<void> {
  await setSetting(db, HEARTBEAT_KEY, String(at));
}

export async function workerStatus(db: Db, now: number = Date.now()): Promise<{ running: boolean; lastSeenAt: number | null }> {
  const raw = await getSetting(db, HEARTBEAT_KEY);
  const lastSeenAt = raw ? Number(raw) : null;
  return { running: lastSeenAt !== null && now - lastSeenAt <= HEARTBEAT_STALE_MS, lastSeenAt };
}
