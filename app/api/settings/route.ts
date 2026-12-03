import { ZodError } from "zod";
import { appDb } from "@/lib/db/app";
import { GOV_JOBS_KEY, parseSettingsInput, setBoolSetting } from "@/lib/repo/settings";

export async function PUT(req: Request) {
  try {
    const input = parseSettingsInput(await req.json());
    await setBoolSetting(await appDb(), GOV_JOBS_KEY, input.govJobsEnabled);
    return Response.json(input);
  } catch (err) {
    if (err instanceof ZodError) return Response.json({ error: err.issues }, { status: 400 });
    if (err instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    throw err;
  }
}
