import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { JobStatus } from "../statuses";

export type AtsName = "greenhouse" | "lever" | "ashby" | "workable";
export type JobAts = AtsName | "other";
export type LocClass = "remote_us" | "south_florida" | "reject" | "unknown";
export type { JobStatus };

export const companies = sqliteTable(
  "companies",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    ats: text("ats").$type<AtsName>().notNull(),
    slug: text("slug").notNull(),
    status: text("status").$type<"active" | "muted">().notNull().default("active"),
    discoveredVia: text("discovered_via").notNull().default("manual"),
    lastCheckedAt: integer("last_checked_at"),
    lastMatchAt: integer("last_match_at"),
  },
  (t) => [uniqueIndex("companies_ats_slug").on(t.ats, t.slug)],
);

export const jobs = sqliteTable("jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  dedupeHash: text("dedupe_hash").notNull().unique(),
  companyId: integer("company_id").references(() => companies.id),
  company: text("company").notNull(),
  title: text("title").notNull(),
  locationText: text("location_text").notNull(),
  locClass: text("loc_class").$type<LocClass>().notNull(),
  remote: integer("remote", { mode: "boolean" }).notNull().default(false),
  description: text("description").notNull().default(""),
  applyUrl: text("apply_url").notNull(),
  ats: text("ats").$type<JobAts>().notNull(),
  postedAt: integer("posted_at"),
  firstSeenAt: integer("first_seen_at").notNull(),
  sources: text("sources", { mode: "json" }).$type<string[]>().notNull(),
  status: text("status").$type<JobStatus>().notNull().default("new"),
  /** When you marked it applied; cleared if you uncheck it. */
  appliedAt: integer("applied_at"),
  /** You marked the posting closed (vs. the worker seeing it leave its board): feeds and boards never reopen it. Only true while status is closed. */
  closedByUser: integer("closed_by_user", { mode: "boolean" }).notNull().default(false),
  /** Scoring attempts that failed on this job (not counting rate limits); see MAX_SCORE_FAILURES in lib/pipeline/score.ts. */
  scoreFailures: integer("score_failures").notNull().default(0),
}, (t) => [
  index("jobs_company_status").on(t.companyId, t.status),
  // Job lists, counts, the live snapshot and the scorer filter on status, location and freshness. Without this
  // they read whole rows, each carrying a ~4.5 KB description. The expression must match `postedOrSeen` in
  // lib/freshness.ts, or SQLite won't use it.
  index("jobs_feed").on(t.status, t.locClass, sql`coalesce(${t.postedAt}, ${t.firstSeenAt})`),
]);

export const scores = sqliteTable("scores", {
  jobId: integer("job_id")
    .primaryKey()
    .references(() => jobs.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  reasons: text("reasons", { mode: "json" }).$type<string[]>().notNull(),
  redFlags: text("red_flags", { mode: "json" }).$type<string[]>().notNull(),
  salary: text("salary"),
  model: text("model").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const profile = sqliteTable("profile", {
  id: integer("id").primaryKey(),
  fullName: text("full_name").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  location: text("location").notNull().default(""),
  links: text("links", { mode: "json" }).$type<Record<string, string>>().notNull().default({}),
  workAuth: text("work_auth").notNull().default(""),
  needsSponsorship: integer("needs_sponsorship", { mode: "boolean" }).notNull().default(false),
  salaryMin: integer("salary_min"),
  resumePath: text("resume_path"),
  resumeText: text("resume_text"),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const runs = sqliteTable("runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  source: text("source").notNull(),
  startedAt: integer("started_at").notNull(),
  finishedAt: integer("finished_at").notNull(),
  ok: integer("ok", { mode: "boolean" }).notNull(),
  fetched: integer("fetched").notNull(),
  kept: integer("kept").notNull(),
  error: text("error"),
});

export type EventKind = "run" | "score" | "worker" | "problem";
export type EventLevel = "info" | "warn" | "error";

/** Worker activity log: one row per run, scoring pass, problem or lifecycle change. */
export const events = sqliteTable(
  "events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: integer("at").notNull(),
    kind: text("kind").$type<EventKind>().notNull(),
    level: text("level").$type<EventLevel>().notNull(),
    source: text("source"),
    message: text("message").notNull(),
  },
  (t) => [index("events_at").on(t.at)],
);

export type Company = typeof companies.$inferSelect;
export type ActivityEvent = typeof events.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type Profile = typeof profile.$inferSelect;
export type Run = typeof runs.$inferSelect;

