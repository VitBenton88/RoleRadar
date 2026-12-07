import { appDb } from "@/lib/db/app";
import { closeJob, markSeen, restoreJobStatus, setJobStatus } from "@/lib/repo/jobs";
import { parseStatusPatch } from "@/lib/statuses";

export async function PATCH(req: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return Response.json({ error: "Invalid id" }, { status: 400 });
  const patch = parseStatusPatch(await req.json().catch(() => null));
  if ("error" in patch) return Response.json({ error: patch.error }, { status: 400 });
  const db = await appDb();

  if (patch.kind === "markSeen") {
    const result = await markSeen(db, id);
    if (result === "missing") return Response.json({ error: "Not found" }, { status: 404 });
    return Response.json({ id, marked: result === "marked" });
  }

  if (patch.kind === "restore") {
    const result = await restoreJobStatus(db, id, patch, patch.from);
    if (result === "missing") return Response.json({ error: "Not found" }, { status: 404 });
    if (result === "conflict") return Response.json({ error: "The job changed since; not restored" }, { status: 409 });
    return Response.json({ id, status: patch.status });
  }

  if (patch.status === "closed") {
    const result = await closeJob(db, id);
    if (result === "missing") return Response.json({ error: "Not found" }, { status: 404 });
    if (result === "applied") return Response.json({ error: "Applied jobs can't be marked closed" }, { status: 409 });
    return Response.json({ id, status: "closed" });
  }

  const found = await setJobStatus(db, id, patch.status);
  return found ? Response.json({ id, status: patch.status }) : Response.json({ error: "Not found" }, { status: 404 });
}
