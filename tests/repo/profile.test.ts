import { describe, expect, it } from "vitest";
import { getProfile, saveProfile } from "@/lib/repo/profile";
import { getSetting, setSetting } from "@/lib/repo/settings";
import { testDb } from "../helpers/db";

describe("profile repo", () => {
  it("returns null before anything is saved", async () => {
    expect(await getProfile(await testDb())).toBeNull();
  });

  it("merges partial saves instead of replacing", async () => {
    const db = await testDb();
    await saveProfile(db, { fullName: "A" });
    await saveProfile(db, { email: "a@b.c" });
    const p = await getProfile(db);
    expect(p?.fullName).toBe("A");
    expect(p?.email).toBe("a@b.c");
  });

  it("accepts an empty save on an existing profile", async () => {
    const db = await testDb();
    await saveProfile(db, { fullName: "A" });
    expect((await saveProfile(db, {})).fullName).toBe("A");
  });
});

describe("settings repo", () => {
  it("round-trips and overwrites values", async () => {
    const db = await testDb();
    expect(await getSetting(db, "lastVisitAt")).toBeNull();
    await setSetting(db, "lastVisitAt", "1");
    await setSetting(db, "lastVisitAt", "2");
    expect(await getSetting(db, "lastVisitAt")).toBe("2");
  });
});

describe("parseProfileInput", () => {
  it("keeps known fields and drops unknown ones", async () => {
    const { parseProfileInput } = await import("@/lib/repo/profile");
    const out = parseProfileInput({ fullName: " Vit ", salaryMin: "120000", id: 9, resumeText: "x" });
    expect(out).toEqual({ fullName: "Vit", salaryMin: 120000 });
  });

  it("treats an empty salary as null", async () => {
    const { parseProfileInput } = await import("@/lib/repo/profile");
    expect(parseProfileInput({ salaryMin: "" })).toEqual({ salaryMin: null });
  });

  it("throws on an invalid email", async () => {
    const { parseProfileInput } = await import("@/lib/repo/profile");
    expect(() => parseProfileInput({ email: "nope" })).toThrow();
  });
});
