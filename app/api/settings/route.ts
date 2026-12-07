import { appDb } from "@/lib/db/app";
import { withInputErrors } from "@/lib/http";
import { parseSettingsInput, setSourceEnabled } from "@/lib/repo/settings";

export function PUT(req: Request) {
  return withInputErrors(async () => {
    const input = parseSettingsInput(await req.json());
    await setSourceEnabled(await appDb(), input.source, input.enabled);
    return Response.json(input);
  });
}
