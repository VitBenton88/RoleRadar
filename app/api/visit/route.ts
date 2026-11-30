import { appDb } from "@/lib/db/app";
import { setSetting } from "@/lib/repo/settings";

/** Marks the dashboard as visited; "new since last visit" counts from here next time. */
export async function POST() {
  const at = Date.now();
  await setSetting(await appDb(), "lastVisitAt", String(at));
  return Response.json({ lastVisitAt: at });
}
