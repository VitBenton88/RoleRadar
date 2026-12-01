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
