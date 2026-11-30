import { appDb } from "@/lib/db/app";
import { markVisited } from "@/lib/repo/dashboard";

/** Marks the dashboard as visited as of `renderedAt`; "new since last visit" counts from there next time. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const at = await markVisited(await appDb(), body?.renderedAt);
  return Response.json({ lastVisitAt: at });
}
