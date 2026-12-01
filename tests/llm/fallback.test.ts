import { describe, expect, it } from "vitest";
import type { Llm } from "@/lib/llm";
import { createFallbackLlm, isDailyQuota, nextPacificMidnight, offsetHours } from "@/lib/llm/fallback";

const DAILY = '{"error":{"code":429,"message":"You exceeded your current quota","details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}';
const OVERLOADED = '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}';
const PER_MINUTE = '{"error":{"code":429,"message":"Quota exceeded","details":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}}';

function model(name: string, behave: () => unknown) {
  const calls: string[] = [];
  const llm: Llm & { calls: string[] } = {
    name,
    calls,
    async json(prompt: string) {
      calls.push(prompt);
      const r = behave();
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return llm;
}

describe("createFallbackLlm", () => {
  it("uses the first model when it works and reports which model answered", async () => {
    const a = model("gemini:a", () => ({ ok: 1 }));
    const b = model("gemini:b", () => ({ ok: 2 }));
    const llm = createFallbackLlm([a, b]);
    expect(await llm.json("p", {})).toEqual({ ok: 1 });
    expect(llm.name).toBe("gemini:a");
    expect(b.calls).toHaveLength(0);
  });

  it("moves to the next model when one is overloaded or per-minute limited", async () => {
    const a = model("gemini:a", () => new Error(OVERLOADED));
    const b = model("gemini:b", () => new Error(PER_MINUTE));
    const c = model("gemini:c", () => ({ ok: 3 }));
    const llm = createFallbackLlm([a, b, c]);
    expect(await llm.json("p", {})).toEqual({ ok: 3 });
    expect(llm.name).toBe("gemini:c");
    // overload/per-minute limits are momentary: the first model is tried again next time
    await llm.json("p2", {});
    expect(a.calls).toEqual(["p", "p2"]);
  });

  it("skips a model whose daily quota is used up until midnight Pacific", async () => {
    let now = Date.UTC(2026, 10, 30, 20, 0); // noon PST
    const a = model("gemini:a", () => new Error(DAILY));
    const b = model("gemini:b", () => ({ ok: 2 }));
    const llm = createFallbackLlm([a, b], () => now);

    await llm.json("p1", {});
    await llm.json("p2", {});
    expect(a.calls).toEqual(["p1"]);

    now = Date.UTC(2026, 11, 1, 8, 1); // 00:01 PST next day
    await llm.json("p3", {});
    expect(a.calls).toEqual(["p1", "p3"]);
  });

  it("fails fast with a daily-quota error once every model is used up", async () => {
    const a = model("gemini:a", () => new Error(DAILY));
    const b = model("gemini:b", () => new Error(DAILY));
    const llm = createFallbackLlm([a, b], () => Date.UTC(2026, 10, 30, 20, 0));
    const first = await llm.json("p1", {}).catch((e) => e);
    expect(isDailyQuota(first)).toBe(true);
    const second = await llm.json("p2", {}).catch((e) => e);
    expect(isDailyQuota(second)).toBe(true);
    expect(a.calls).toHaveLength(1);
    expect(b.calls).toHaveLength(1);
  });

  it("treats a server-side deadline (504) as momentary and moves on", async () => {
    const a = model("gemini:a", () => new Error('{"error":{"code":504,"message":"Deadline expired before operation could complete.","status":"DEADLINE_EXCEEDED"}}'));
    const b = model("gemini:b", () => ({ ok: 2 }));
    expect(await createFallbackLlm([a, b]).json("p", {})).toEqual({ ok: 2 });
  });

  it("rethrows the last error when every model is only momentarily unavailable", async () => {
    const llm = createFallbackLlm([model("gemini:a", () => new Error(OVERLOADED)), model("gemini:b", () => new Error(OVERLOADED))]);
    await expect(llm.json("p", {})).rejects.toThrow(/high demand/);
  });

  it("does not fall back on other errors", async () => {
    const b = model("gemini:b", () => ({ ok: 2 }));
    const llm = createFallbackLlm([model("gemini:a", () => new Error("Unexpected token < in JSON")), b]);
    await expect(llm.json("p", {})).rejects.toThrow(/Unexpected token/);
    expect(b.calls).toHaveLength(0);
  });
});

describe("offsetHours", () => {
  it("reads Intl's short offset and falls back to Pacific standard time when it's missing", () => {
    expect(offsetHours("GMT-8")).toBe(-8);
    expect(offsetHours("GMT-7")).toBe(-7);
    expect(offsetHours("GMT")).toBe(0);
    expect(offsetHours(undefined)).toBe(-8);
    expect(offsetHours("PST")).toBe(-8);
  });
});

describe("nextPacificMidnight", () => {
  it("returns the next midnight in Los Angeles time", () => {
    expect(nextPacificMidnight(Date.UTC(2026, 10, 30, 20, 0))).toBe(Date.UTC(2026, 11, 1, 8, 0)); // PST
    expect(nextPacificMidnight(Date.UTC(2026, 6, 4, 18, 0))).toBe(Date.UTC(2026, 6, 5, 7, 0)); // PDT
    expect(nextPacificMidnight(Date.UTC(2026, 11, 1, 7, 59))).toBe(Date.UTC(2026, 11, 1, 8, 0));
  });
});
