import { ZodError } from "zod";

/** Run a route handler that reads a JSON body: unreadable JSON, or input that fails validation, becomes a 400. */
export async function withInputErrors(handle: () => Promise<Response>): Promise<Response> {
  try {
    return await handle();
  } catch (err) {
    if (err instanceof ZodError) return Response.json({ error: err.issues }, { status: 400 });
    if (err instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    throw err;
  }
}
