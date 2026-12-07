import { appDb } from "@/lib/db/app";
import { withInputErrors } from "@/lib/http";
import { getProfile, parseProfileInput, saveProfile } from "@/lib/repo/profile";

export async function GET() {
  return Response.json(await getProfile(await appDb()));
}

export function PUT(req: Request) {
  return withInputErrors(async () => {
    const input = parseProfileInput(await req.json());
    return Response.json(await saveProfile(await appDb(), input));
  });
}
