import { describe, expect, it } from "vitest";
import { getBoolSetting, getGovJobs, GOV_JOBS_KEY, parseSettingsInput, setBoolSetting, setGovJobsEnabled } from "@/lib/repo/settings";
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

describe("government jobs setting", () => {
  it("is off by default, and turning it on records when", async () => {
    const db = await testDb();
    expect(await getGovJobs(db)).toEqual({ enabled: false, since: null });
    await setGovJobsEnabled(db, true, 500);
    expect(await getGovJobs(db)).toEqual({ enabled: true, since: 500 });
    await setGovJobsEnabled(db, false, 900); // turning it off keeps the last switch-on time
    expect(await getGovJobs(db)).toEqual({ enabled: false, since: 500 });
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
