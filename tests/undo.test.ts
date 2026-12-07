import { describe, expect, it } from "vitest";
import { buildUndoEntry, isMacPlatform, isUndoKey, popEntry, pushEntry, restoredLabel, seenIfNew, undoKeyLabel, undoLabel } from "@/lib/undo";

const entry = (jobId: number) => ({ jobId });

describe("undo stack", () => {
  it("keeps the newest last and drops the oldest past the cap", () => {
    let stack: ReturnType<typeof entry>[] = [];
    for (let i = 1; i <= 12; i++) stack = pushEntry(stack, entry(i));
    expect(stack.map((e) => e.jobId)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("pops the newest entry", () => {
    const [top, rest] = popEntry([entry(1), entry(2)])!;
    expect(top.jobId).toBe(2);
    expect(rest.map((e) => e.jobId)).toEqual([1]);
    expect(popEntry([])).toBeNull();
  });
});

describe("undoLabel", () => {
  it("names each undoable action", () => {
    expect(undoLabel("new", "dismissed", "FE")).toBe('Dismissed "FE"');
    expect(undoLabel("seen", "applied", "FE")).toBe('Marked "FE" applied');
    expect(undoLabel("applied", "seen", "FE")).toBe('Unmarked "FE" as applied');
    expect(undoLabel("new", "queued", "FE")).toBe('Queued "FE"');
    expect(undoLabel("queued", "seen", "FE")).toBe('Removed "FE" from queue');
  });

  it("names marking a posting closed", () => {
    for (const prev of ["new", "seen", "queued", "dismissed"] as const) {
      expect(undoLabel(prev, "closed", "FE")).toBe('Marked "FE" closed');
    }
    expect(undoLabel("closed", "closed", "FE")).toBeNull();
  });

  it("skips side effects and anything the worker owns", () => {
    expect(undoLabel("new", "seen", "FE")).toBeNull(); // opening a job
    expect(undoLabel("closed", "dismissed", "FE")).toBeNull(); // undo can't put a job back to closed
  });
});

describe("restoredLabel", () => {
  it("says how many undos are left", () => {
    expect(restoredLabel("FE", 0)).toBe('Restored "FE"');
    expect(restoredLabel("FE", 2)).toBe('Restored "FE" · 2 more to undo');
  });
});

describe("isUndoKey", () => {
  const key = (over: Partial<Parameters<typeof isUndoKey>[0]> = {}) => ({
    key: "z",
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    repeat: false,
    ...over,
  });

  it("is Cmd+Z on a Mac and Ctrl+Z elsewhere", () => {
    expect(isUndoKey(key({ metaKey: true }), true)).toBe(true);
    expect(isUndoKey(key({ ctrlKey: true }), true)).toBe(false);
    expect(isUndoKey(key({ ctrlKey: true }), false)).toBe(true);
    expect(isUndoKey(key({ metaKey: true }), false)).toBe(false);
  });

  it("ignores redo, other modifiers, held keys and other letters", () => {
    expect(isUndoKey(key({ metaKey: true, shiftKey: true, key: "Z" }), true)).toBe(false);
    expect(isUndoKey(key({ metaKey: true, altKey: true }), true)).toBe(false);
    expect(isUndoKey(key({ metaKey: true, repeat: true }), true)).toBe(false);
    expect(isUndoKey(key({ metaKey: true, key: "y" }), true)).toBe(false);
    expect(isUndoKey(key(), true)).toBe(false);
  });
});

describe("platform", () => {
  it("detects Apple platforms", () => {
    expect(["MacIntel", "macOS", "iPhone"].every(isMacPlatform)).toBe(true);
    expect(["Win32", "Windows", "Linux x86_64", ""].some(isMacPlatform)).toBe(false);
  });

  it("shows the matching shortcut", () => {
    expect(undoKeyLabel(true)).toBe("⌘Z");
    expect(undoKeyLabel(false)).toBe("Ctrl+Z");
  });
});

describe("buildUndoEntry", () => {
  const job = { id: 7, title: "FE" };

  it("records what the job was, the change and its label", () => {
    expect(buildUndoEntry(job, { status: "queued", appliedAt: null }, "applied")).toEqual({
      jobId: 7,
      title: "FE",
      prev: { status: "queued", appliedAt: null },
      next: "applied",
      label: 'Marked "FE" applied',
    });
  });

  it("is null when the change can't be undone", () => {
    expect(buildUndoEntry(job, { status: "closed", appliedAt: null }, "seen")).toBeNull();
    expect(buildUndoEntry(job, { status: "new", appliedAt: null }, "seen")).toBeNull();
  });

  it("treats a new job on its page as already seen", () => {
    expect(seenIfNew("new")).toBe("seen");
    expect(seenIfNew("queued")).toBe("queued");
  });
});
