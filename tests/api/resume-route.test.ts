import { describe, expect, it, vi } from "vitest";

// The route's DB helper is marked server-only; these tests never reach it.
vi.mock("server-only", () => ({}));
const { POST } = await import("@/app/api/resume/route");

const upload = (bytes: string) => {
  const body = new FormData();
  body.set("file", new File([bytes], "resume.pdf", { type: "application/pdf" }));
  return POST(new Request("http://localhost/api/resume", { method: "POST", body }));
};

// A file that can't be read fails before anything is written, so this needs no DB or data dir.
describe("POST /api/resume", () => {
  it("answers 422 with a readable message when the PDF can't be parsed", async () => {
    const res = await upload("%PDF-1.7\nthis is not really a pdf");
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "Couldn't read that PDF. Try exporting it again." });
  });
});
