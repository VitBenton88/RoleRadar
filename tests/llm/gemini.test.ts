import { describe, expect, it } from "vitest";
import { geminiModels, geminiRpm } from "@/lib/llm";
import { GEMINI_HTTP_OPTIONS } from "@/lib/llm/gemini";

describe("gemini client options", () => {
  it("fails fast so the fallback chain can move on: no SDK retries, 60s request limit", () => {
    expect(GEMINI_HTTP_OPTIONS.retryOptions).toEqual({ attempts: 1 });
    expect(GEMINI_HTTP_OPTIONS.timeout).toBe(60_000);
  });
});

describe("geminiModels", () => {
  it("defaults to a chain of Flash models, best first", () => {
    expect(geminiModels({})).toEqual([
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ]);
  });

  it("puts GEMINI_MODEL first, and GEMINI_MODELS replaces the chain", () => {
    expect(geminiModels({ GEMINI_MODEL: "gemini-3.5-flash" }).slice(0, 2)).toEqual(["gemini-3.5-flash", "gemini-3.8-flash"]);
    expect(geminiModels({ GEMINI_MODEL: "gemini-3.5-flash" })).toHaveLength(5);
    expect(geminiModels({ GEMINI_MODELS: " a , b,,c " })).toEqual(["a", "b", "c"]);
  });
});

describe("geminiRpm", () => {
  it("defaults under the free tier's 5 requests/minute and can be overridden", () => {
    expect(geminiRpm({})).toBe(4);
    expect(geminiRpm({ GEMINI_RPM: "12" })).toBe(12);
    expect(geminiRpm({ GEMINI_RPM: "nope" })).toBe(4);
    expect(geminiRpm({ GEMINI_RPM: "0" })).toBe(4);
  });
});
