import { afterEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "@/lib/llm/rate-limit";

describe("createRateLimiter", () => {
  afterEach(() => vi.useRealTimers());

  it("spaces calls at least 60000/rpm ms apart", async () => {
    vi.useFakeTimers();
    const limit = createRateLimiter(60);
    const start = Date.now();
    const done: number[] = [];
    const all = Promise.all([1, 2, 3].map(() => limit(async () => done.push(Date.now() - start))));
    await vi.runAllTimersAsync();
    await all;
    expect(done).toEqual([0, 1000, 2000]);
  });

  it("keeps going after a call throws", async () => {
    const limit = createRateLimiter(60_000);
    await expect(limit(async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(await limit(async () => 2)).toBe(2);
  });
});
