import { describe, expect, it } from "vitest";
import { timeAgo } from "@/lib/format";

describe("timeAgo", () => {
  const now = 10 * 86_400_000;
  it.each([
    [now - 30_000, "just now"],
    [now - 5 * 60_000, "5m ago"],
    [now - 3 * 3_600_000, "3h ago"],
    [now - 2 * 86_400_000, "2d ago"],
    [now + 60_000, "just now"],
  ])("%i → %s", (t, expected) => expect(timeAgo(t, now)).toBe(expected));

  it("returns an em dash for null", () => expect(timeAgo(null, now)).toBe("—"));
});

describe("timeUntil", () => {
  it.each([
    [10 * 60_000 + 17 * 60_000, 10 * 60_000, "in 17m"],
    [10 * 60_000 + 20_000, 10 * 60_000, "in under a minute"],
    [10 * 60_000 - 1, 10 * 60_000, "now"],
    [10 * 60_000 + 2 * 3_600_000 + 5 * 60_000, 10 * 60_000, "in 2h 5m"],
  ])("%i from %i → %s", async (t, now, expected) => {
    const { timeUntil } = await import("@/lib/format");
    expect(timeUntil(t, now)).toBe(expected);
  });
});

describe("dayLabel", () => {
  it("says Today, Yesterday, or the date", async () => {
    const { dayLabel } = await import("@/lib/format");
    const now = new Date(2026, 10, 30, 15, 0).getTime();
    expect(dayLabel(new Date(2026, 10, 30, 0, 5).getTime(), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 10, 29, 23, 59).getTime(), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 10, 25, 9, 0).getTime(), now)).toBe("Wed, Nov 25");
  });
});
