import { describe, expect, it } from "vitest";
import { getProfile, parseProfileInput, saveProfile } from "@/lib/repo/profile";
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

describe("parseProfileInput", () => {
  it("keeps known fields and drops unknown ones", () => {
    const out = parseProfileInput({ fullName: " Vit ", salaryMin: "120000", id: 9, resumeText: "x" });
    expect(out).toEqual({ fullName: "Vit", salaryMin: 120000 });
  });

  it("treats an empty salary as null", () => {
    expect(parseProfileInput({ salaryMin: "" })).toEqual({ salaryMin: null });
  });

  it("throws on an invalid email", () => {
    expect(() => parseProfileInput({ email: "nope" })).toThrow();
  });
});
