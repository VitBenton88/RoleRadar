import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { scores } from "@/lib/db/schema";
import { upsertJobs } from "@/lib/repo/jobs";
import { testDb } from "../helpers/db";
import { idsByTitle, makeJob, scoreRow } from "../helpers/jobs";

let db: Db;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/app", () => ({ appDb: async () => db }));
const { GET } = await import("@/app/api/jobs/[id]/route");

const get = (id: string) =>
  GET(new Request(`http://localhost/api/jobs/${id}`), { params: Promise.resolve({ id }) } as RouteContext<"/api/jobs/[id]">);

beforeEach(async () => {
  db = await testDb();
});

describe("GET /api/jobs/[id]", () => {
  it("answers with the preview: an excerpt of the description and the fit notes", async () => {
    await upsertJobs(db, [makeJob({ description: "word ".repeat(400) })], 1);
    const { "Frontend Engineer": id } = await idsByTitle(db);
    await db.insert(scores).values({ ...scoreRow(id, 80), reasons: ["React"], redFlags: ["On-call"] });

    const res = await get(String(id));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ id, truncated: true, reasons: ["React"], redFlags: ["On-call"] });
    expect(body.excerpt.length).toBeLessThanOrEqual(800);
    expect(body).not.toHaveProperty("description");
  });

  it("gives null fit notes for an unscored job", async () => {
    await upsertJobs(db, [makeJob()], 1);
    const { "Frontend Engineer": id } = await idsByTitle(db);
    expect(await (await get(String(id))).json()).toEqual({ id, excerpt: "Build UIs", truncated: false, reasons: null, redFlags: null });
  });

  it("answers 404 for a missing job and 400 for a bad id", async () => {
    expect((await get("999")).status).toBe(404);
    expect((await get("abc")).status).toBe(400);
  });
});
