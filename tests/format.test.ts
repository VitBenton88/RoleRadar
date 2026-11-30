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
