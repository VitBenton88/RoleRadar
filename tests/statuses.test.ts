import { describe, expect, it } from "vitest";
import { canMarkClosed, isPatchableStatus, parseStatusPatch } from "@/lib/statuses";

describe("isPatchableStatus", () => {
  it("accepts only seen, dismissed, queued, applied, closed", () => {
    expect(["seen", "dismissed", "queued", "applied", "closed"].every(isPatchableStatus)).toBe(true);
    expect(isPatchableStatus("new")).toBe(false);
    expect(isPatchableStatus(5)).toBe(false);
  });
});

describe("parseStatusPatch", () => {
  it("keeps the plain status update as it was", () => {
    expect(parseStatusPatch({ status: "seen" })).toEqual({ kind: "set", status: "seen" });
    expect(parseStatusPatch({ status: "new" })).toHaveProperty("error");
    expect(parseStatusPatch({ status: "closed" })).toEqual({ kind: "set", status: "closed" });
  });

  it("accepts an undo back to new, never to closed", () => {
    expect(parseStatusPatch({ restore: { status: "new", appliedAt: null }, from: "dismissed" })).toEqual({
      kind: "restore",
      status: "new",
      appliedAt: null,
      from: "dismissed",
    });
    expect(parseStatusPatch({ restore: { status: "closed", appliedAt: null }, from: "seen" })).toHaveProperty("error");
    expect(parseStatusPatch({ restore: { status: "seen", appliedAt: null }, from: "closed" })).toMatchObject({ kind: "restore" });
  });

  it("needs an applied date exactly when restoring applied", () => {
    expect(parseStatusPatch({ restore: { status: "applied", appliedAt: 5000 }, from: "seen" })).toMatchObject({ kind: "restore" });
    expect(parseStatusPatch({ restore: { status: "applied", appliedAt: null }, from: "seen" })).toHaveProperty("error");
    expect(parseStatusPatch({ restore: { status: "applied", appliedAt: 1.5 }, from: "seen" })).toHaveProperty("error");
    expect(parseStatusPatch({ restore: { status: "seen", appliedAt: 5000 }, from: "applied" })).toHaveProperty("error");
  });

  it("accepts the open-a-job mark-seen on its own, and nothing mixed with it", () => {
    expect(parseStatusPatch({ markSeen: true })).toEqual({ kind: "markSeen" });
    expect(parseStatusPatch({ markSeen: false })).toHaveProperty("error");
    expect(parseStatusPatch({ markSeen: true, status: "applied" })).toHaveProperty("error");
    expect(parseStatusPatch({ markSeen: true, restore: { status: "new", appliedAt: null }, from: "seen" })).toHaveProperty("error");
  });

  it("rejects a bad from status or body", () => {
    expect(parseStatusPatch({ restore: { status: "new", appliedAt: null }, from: "new" })).toHaveProperty("error");
    expect(parseStatusPatch(null)).toHaveProperty("error");
    expect(parseStatusPatch("seen")).toHaveProperty("error");
  });
});

describe("canMarkClosed", () => {
  it("is for jobs you haven't applied to that aren't closed yet", () => {
    expect(["new", "seen", "queued", "dismissed"].every((s) => canMarkClosed(s as never))).toBe(true);
    expect(canMarkClosed("applied")).toBe(false);
    expect(canMarkClosed("closed")).toBe(false);
  });
});
