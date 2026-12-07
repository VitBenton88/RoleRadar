import { describe, expect, it, vi } from "vitest";

// The route's DB helper is marked server-only; these tests never reach it.
vi.mock("server-only", () => ({}));
const { PUT } = await import("@/app/api/settings/route");

const put = (body: string) =>
  PUT(new Request("http://localhost/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body }));

// Bad input is rejected before the database is touched, so these need no DB.
describe("PUT /api/settings", () => {
  it("answers 400 to invalid JSON", async () => {
    const res = await put("{not json");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid JSON" });
  });

  // Which bodies are invalid is covered by parseSettingsInput in tests/repo/settings.test.ts.
  it("answers 400 to a body that fails validation", async () => {
    expect((await put(JSON.stringify({ source: "monster", enabled: true }))).status).toBe(400);
  });
});
