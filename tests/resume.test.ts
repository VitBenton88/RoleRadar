import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractResumeText } from "@/lib/resume";

describe("extractResumeText", () => {
  it("extracts text from a PDF", async () => {
    const buf = new Uint8Array(readFileSync("tests/fixtures/resume.pdf"));
    const text = await extractResumeText(buf);
    expect(text).toContain("React");
    expect(text).not.toMatch(/\s{2,}/);
  });

  it("rejects bytes that are not a PDF", async () => {
    await expect(extractResumeText(new TextEncoder().encode("hello"))).rejects.toThrow(/not a pdf/i);
  });
});
