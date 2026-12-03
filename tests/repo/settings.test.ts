import { describe, expect, it } from "vitest";
import { getBoolSetting, GOV_JOBS_KEY, parseSettingsInput, setBoolSetting } from "@/lib/repo/settings";
import { testDb } from "../helpers/db";

describe("bool settings", () => {
  it("falls back when unset and round-trips true and false", async () => {
    const db = await testDb();
    expect(await getBoolSetting(db, GOV_JOBS_KEY, false)).toBe(false);
    expect(await getBoolSetting(db, GOV_JOBS_KEY, true)).toBe(true);
    await setBoolSetting(db, GOV_JOBS_KEY, true);
    expect(await getBoolSetting(db, GOV_JOBS_KEY, false)).toBe(true);
    await setBoolSetting(db, GOV_JOBS_KEY, false);
    expect(await getBoolSetting(db, GOV_JOBS_KEY, true)).toBe(false);
  });
});

describe("parseSettingsInput", () => {
  it("accepts a boolean govJobsEnabled and rejects anything else", () => {
    expect(parseSettingsInput({ govJobsEnabled: true })).toEqual({ govJobsEnabled: true });
    expect(() => parseSettingsInput({ govJobsEnabled: "yes" })).toThrow();
    expect(() => parseSettingsInput({})).toThrow();
    expect(() => parseSettingsInput({ govJobsEnabled: true, other: 1 })).toThrow();
  });
});
