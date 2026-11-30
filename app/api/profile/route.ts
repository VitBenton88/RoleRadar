import { ZodError } from "zod";
import { appDb } from "@/lib/db/app";
import { getProfile, parseProfileInput, saveProfile } from "@/lib/repo/profile";

export async function GET() {
  return Response.json(await getProfile(await appDb()));
}

export async function PUT(req: Request) {
  try {
    const input = parseProfileInput(await req.json());
    return Response.json(await saveProfile(await appDb(), input));
  } catch (err) {
    if (err instanceof ZodError) return Response.json({ error: err.issues }, { status: 400 });
    if (err instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    throw err;
  }
}
