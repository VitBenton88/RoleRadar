import { appDb } from "@/lib/db/app";
import { closeJob, getJobPreview, markSeen, parseJobId, restoreJobStatus, setJobStatus } from "@/lib/repo/jobs";
import { parseStatusPatch } from "@/lib/statuses";

const notFound = () => Response.json({ error: "Not found" }, { status: 404 });

/** A job's preview for the list's Preview dialog. Never cached: scoring can change it at any time. */
export async function GET(_req: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const id = parseJobId((await ctx.params).id);
  if (id === null) return Response.json({ error: "Invalid id" }, { status: 400 });
  const preview = await getJobPreview(await appDb(), id);
  return preview ? Response.json(preview, { headers: { "Cache-Control": "no-store" } }) : notFound();
}

export async function PATCH(req: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const id = parseJobId((await ctx.params).id);
  if (id === null) return Response.json({ error: "Invalid id" }, { status: 400 });
  const patch = parseStatusPatch(await req.json().catch(() => null));
  if ("error" in patch) return Response.json({ error: patch.error }, { status: 400 });
  const db = await appDb();

  if (patch.kind === "markSeen") {
    const result = await markSeen(db, id);
    if (result === "missing") return notFound();
    return Response.json({ id, marked: result === "marked" });
  }

  if (patch.kind === "restore") {
    const result = await restoreJobStatus(db, id, patch, patch.from);
    if (result === "missing") return notFound();
    if (result === "conflict") return Response.json({ error: "The job changed since; not restored" }, { status: 409 });
    return Response.json({ id, status: patch.status });
  }

  if (patch.status === "closed") {
    const result = await closeJob(db, id);
    if (result === "missing") return notFound();
    if (result === "applied") return Response.json({ error: "Applied jobs can't be marked closed" }, { status: 409 });
    return Response.json({ id, status: "closed" });
  }

  const found = await setJobStatus(db, id, patch.status);
  return found ? Response.json({ id, status: patch.status }) : notFound();
}
