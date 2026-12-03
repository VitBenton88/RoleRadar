/** Every job status, in one place. closed: the posting disappeared from its company's board. */
export const JOB_STATUSES = ["new", "seen", "queued", "applied", "dismissed", "closed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** The statuses you can set from the UI (new and closed are set by the worker). */
export const PATCHABLE_STATUSES = ["seen", "dismissed", "queued", "applied"] as const satisfies readonly JobStatus[];
export type PatchableStatus = (typeof PATCHABLE_STATUSES)[number];

export const isJobStatus = (v: unknown): v is JobStatus =>
  typeof v === "string" && (JOB_STATUSES as readonly string[]).includes(v);

export const isPatchableStatus = (v: unknown): v is PatchableStatus =>
  typeof v === "string" && (PATCHABLE_STATUSES as readonly string[]).includes(v);

/** What undo may put a job back to: anything but closed, which only the worker sets. */
export const RESTORABLE_STATUSES = ["new", "seen", "queued", "applied", "dismissed"] as const satisfies readonly JobStatus[];
export type RestorableStatus = (typeof RESTORABLE_STATUSES)[number];

const isRestorableStatus = (v: unknown): v is RestorableStatus =>
  typeof v === "string" && (RESTORABLE_STATUSES as readonly string[]).includes(v);

export type StatusPatch =
  | { kind: "set"; status: PatchableStatus }
  | { kind: "restore"; status: RestorableStatus; appliedAt: number | null; from: PatchableStatus }
  | { error: string };

/**
 * A PATCH /api/jobs/[id] body: either `{status}` (a normal change) or, for undo,
 * `{restore: {status, appliedAt}, from}`: put the job back exactly as it was, if it is still `from`.
 */
export function parseStatusPatch(body: unknown): StatusPatch {
  if (typeof body !== "object" || body === null) return { error: "Body must be a JSON object" };
  const b = body as Record<string, unknown>;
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
