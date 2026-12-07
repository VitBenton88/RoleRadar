/** Every job status, in one place. closed: the posting is gone (it left its company's board, or you marked it closed). */
export const JOB_STATUSES = ["new", "seen", "queued", "applied", "dismissed", "closed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Jobs still in play: not applied to, dismissed or closed. The Jobs page's default filter and the fresh-match chip use these. */
export const ACTIVE_STATUSES = ["new", "seen", "queued"] as const satisfies readonly JobStatus[];
/** The dashboard's New list: unread and read jobs you haven't acted on (queued jobs have their own section). */
export const NEW_LIST_STATUSES = ["new", "seen"] as const satisfies readonly JobStatus[];
/** Jobs you'll never act on, so they aren't scored or counted. */
export const HIDDEN_STATUSES = ["dismissed", "closed"] as const satisfies readonly JobStatus[];

/** The statuses you can set from the UI (new is set by the worker; closed by the worker or by you). */
export const PATCHABLE_STATUSES = ["seen", "dismissed", "queued", "applied", "closed"] as const satisfies readonly JobStatus[];
export type PatchableStatus = (typeof PATCHABLE_STATUSES)[number];

export const isJobStatus = (v: unknown): v is JobStatus =>
  typeof v === "string" && (JOB_STATUSES as readonly string[]).includes(v);

/** Applied jobs keep their record (and date), so only jobs you haven't applied to can be marked closed. */
export const canMarkClosed = (status: JobStatus) => status !== "applied" && status !== "closed";

export const isPatchableStatus = (v: unknown): v is PatchableStatus =>
  typeof v === "string" && (PATCHABLE_STATUSES as readonly string[]).includes(v);

/** What undo may put a job back to: anything but closed (undo reopens closed jobs, it never closes them). */
export const RESTORABLE_STATUSES = ["new", "seen", "queued", "applied", "dismissed"] as const satisfies readonly JobStatus[];
export type RestorableStatus = (typeof RESTORABLE_STATUSES)[number];

const isRestorableStatus = (v: unknown): v is RestorableStatus =>
  typeof v === "string" && (RESTORABLE_STATUSES as readonly string[]).includes(v);

export type StatusPatch =
  | { kind: "set"; status: PatchableStatus }
  | { kind: "markSeen" }
  | { kind: "restore"; status: RestorableStatus; appliedAt: number | null; from: PatchableStatus }
  | { error: string };

/**
 * A PATCH /api/jobs/[id] body: either `{status}` (a normal change) or, for undo,
 * `{restore: {status, appliedAt}, from}`: put the job back exactly as it was, if it is still `from`,
 * or `{markSeen: true}`: opening the job marks it read, if it is still new.
 */
export function parseStatusPatch(body: unknown): StatusPatch {
  if (typeof body !== "object" || body === null) return { error: "Body must be a JSON object" };
  const b = body as Record<string, unknown>;
  if (b.markSeen !== undefined) {
    return b.markSeen === true && b.status === undefined && b.restore === undefined
      ? { kind: "markSeen" }
      : { error: "markSeen must be true and sent on its own" };
  }
  if (b.restore === undefined) {
    return isPatchableStatus(b.status)
      ? { kind: "set", status: b.status }
      : { error: `status must be one of ${PATCHABLE_STATUSES.join(", ")}` };
  }
  const r = b.restore as Record<string, unknown> | null;
  if (typeof r !== "object" || r === null || !isRestorableStatus(r.status)) {
    return { error: `restore.status must be one of ${RESTORABLE_STATUSES.join(", ")}` };
  }
  if (!isPatchableStatus(b.from)) return { error: `from must be one of ${PATCHABLE_STATUSES.join(", ")}` };
  const appliedAt = r.appliedAt;
  const validDate = typeof appliedAt === "number" && Number.isInteger(appliedAt) && appliedAt > 0;
  if (r.status === "applied" ? !validDate : appliedAt !== null) {
    return { error: "restore.appliedAt must be a date for applied, otherwise null" };
  }
  return { kind: "restore", status: r.status, appliedAt: appliedAt as number | null, from: b.from };
}
