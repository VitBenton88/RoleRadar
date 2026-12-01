import { appDb } from "@/lib/db/app";
import { setJobStatus } from "@/lib/repo/jobs";
import { isPatchableStatus, PATCHABLE_STATUSES } from "@/lib/statuses";

export async function PATCH(req: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return Response.json({ error: "Invalid id" }, { status: 400 });
  const body = await req.json().catch(() => null);
  if (!isPatchableStatus(body?.status)) {
    return Response.json({ error: `status must be one of ${PATCHABLE_STATUSES.join(", ")}` }, { status: 400 });
  }
  const found = await setJobStatus(await appDb(), id, body.status);
  return found ? Response.json({ id, status: body.status }) : Response.json({ error: "Not found" }, { status: 404 });
}
