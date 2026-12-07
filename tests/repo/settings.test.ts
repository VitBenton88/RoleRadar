import { describe, expect, it } from "vitest";
import {
  getBoolSetting,
  getSetting,
  getSourceSettings,
  GOV_JOBS_KEY,
  isSourceEnabled,
  parseSettingsInput,
  setBoolSetting,
  setSetting,
  setSourceEnabled,
} from "@/lib/repo/settings";
import { SOURCE_CATALOG } from "@/lib/source-catalog";
import { testDb } from "../helpers/db";

describe("settings", () => {
  it("round-trips and overwrites values", async () => {
    const db = await testDb();
    expect(await getSetting(db, "lastVisitAt")).toBeNull();
    await setSetting(db, "lastVisitAt", "1");
    await setSetting(db, "lastVisitAt", "2");
    expect(await getSetting(db, "lastVisitAt")).toBe("2");
  });
});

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

describe("source settings", () => {
  it("every source is on by default except government jobs", async () => {
    const db = await testDb();
    const all = await getSourceSettings(db);
    for (const { name } of SOURCE_CATALOG) {
      expect(all[name]).toEqual({ enabled: name !== "usajobs", since: null });
      expect(await isSourceEnabled(db, name)).toBe(name !== "usajobs");
    }
  });

  it("government jobs keeps the setting saved before there were other toggles", async () => {
    const db = await testDb();
    await setBoolSetting(db, GOV_JOBS_KEY, true);
    expect(await isSourceEnabled(db, "usajobs")).toBe(true);
  });

  it("turning a source on records when, turning it off keeps that time, and other sources are untouched", async () => {
    const db = await testDb();
    await setSourceEnabled(db, "remotive", false, 100);
    expect((await getSourceSettings(db)).remotive).toEqual({ enabled: false, since: null });
    await setSourceEnabled(db, "remotive", true, 500);
    await setSourceEnabled(db, "usajobs", true, 600);
    await setSourceEnabled(db, "usajobs", false, 900);
    const all = await getSourceSettings(db);
    expect(all.remotive).toEqual({ enabled: true, since: 500 });
    expect(all.usajobs).toEqual({ enabled: false, since: 600 });
    expect(all.greenhouse).toEqual({ enabled: true, since: null });
  });

  it("ignores a since that isn't a number", async () => {
    const db = await testDb();
    await setSetting(db, "sources:lever:since", "garbage");
    expect((await getSourceSettings(db)).lever.since).toBeNull();
  });

  it("an unknown source counts as on", async () => {
    expect(await isSourceEnabled(await testDb(), "jsearch/usajobs")).toBe(true);
  });
});

describe("parseSettingsInput", () => {
  it("accepts a known source with a boolean and rejects anything else", () => {
    expect(parseSettingsInput({ source: "remotive", enabled: false })).toEqual({ source: "remotive", enabled: false });
    expect(() => parseSettingsInput({ source: "monster", enabled: true })).toThrow();
    expect(() => parseSettingsInput({ source: "remotive", enabled: "yes" })).toThrow();
    expect(() => parseSettingsInput({ source: "remotive" })).toThrow();
    expect(() => parseSettingsInput({ govJobsEnabled: true })).toThrow();
    expect(() => parseSettingsInput({ source: "remotive", enabled: true, other: 1 })).toThrow();
  });
});
