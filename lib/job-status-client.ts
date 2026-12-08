import type { JobPreview } from "@/lib/repo/jobs";
import type { PatchableStatus, RestorableStatus } from "@/lib/statuses";

async function patch(id: number, body: unknown): Promise<Response | null> {
  try {
    return await fetch(`/api/jobs/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return null;
  }
}

/** Save a job's status from the browser. Resolves false (never throws) if it wasn't saved. */
export async function patchStatus(id: number, status: PatchableStatus): Promise<boolean> {
  return (await patch(id, { status }))?.ok ?? false;
}

/** Opening a job: mark it read if it is still new (the server leaves it alone otherwise). False if not saved. */
export async function markSeen(id: number): Promise<boolean> {
  return (await patch(id, { markSeen: true }))?.ok ?? false;
}

/**
 * Undo: put a job back to `prev` if it is still `from`. "conflict" means it changed since (or is gone),
 * so the undo no longer applies; "failed" means it didn't reach the server and can be retried.
 */
export async function restoreStatus(
  id: number,
  prev: { status: RestorableStatus; appliedAt: number | null },
  from: PatchableStatus,
): Promise<"ok" | "conflict" | "failed"> {
  const res = await patch(id, { restore: prev, from });
  if (!res) return "failed";
  if (res.ok) return "ok";
  return res.status === 409 || res.status === 404 ? "conflict" : "failed";
}

/** A job's preview from the browser. Resolves null (never throws) if it couldn't be loaded or was aborted. */
export async function fetchPreview(id: number, signal?: AbortSignal): Promise<JobPreview | null> {
  try {
    const res = await fetch(`/api/jobs/${id}`, { cache: "no-store", signal });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    const p = json as Partial<JobPreview> | null;
    return typeof p?.excerpt === "string" && typeof p.truncated === "boolean" ? (p as JobPreview) : null;
  } catch {
    return null;
  }
}
