import { describe, expect, it } from "vitest";
import { quotaUsed, takeQuota } from "@/lib/repo/quota";
import { testDb } from "../helpers/db";

describe("takeQuota", () => {
  it("allows requests up to the monthly limit, then refuses", async () => {
    const db = await testDb();
    const nov = new Date(2026, 10, 15).getTime();
    expect(await takeQuota(db, "jsearch", 2, nov)).toBe(true);
    expect(await takeQuota(db, "jsearch", 2, nov)).toBe(true);
    expect(await takeQuota(db, "jsearch", 2, nov)).toBe(false);
    expect(await quotaUsed(db, "jsearch", nov)).toBe(2);
  });

  it("starts fresh each calendar month", async () => {
    const db = await testDb();
    await takeQuota(db, "jsearch", 1, new Date(2026, 10, 30).getTime());
    expect(await takeQuota(db, "jsearch", 1, new Date(2026, 11, 1).getTime())).toBe(true);
  });
});
