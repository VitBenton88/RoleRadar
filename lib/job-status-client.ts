import type { PatchableStatus } from "@/lib/statuses";

/** Save a job's status from the browser. Resolves false (never throws) if it wasn't saved. */
export async function patchStatus(id: number, status: PatchableStatus): Promise<boolean> {
  try {
    const res = await fetch(`/api/jobs/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
