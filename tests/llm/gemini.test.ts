import { describe, expect, it } from "vitest";
import { GEMINI_HTTP_OPTIONS } from "@/lib/llm/gemini";

describe("gemini client options", () => {
  it("fails fast so the fallback chain can move on: no SDK retries, 60s request limit", () => {
    expect(GEMINI_HTTP_OPTIONS.retryOptions).toEqual({ attempts: 1 });
    expect(GEMINI_HTTP_OPTIONS.timeout).toBe(60_000);
  });
});
