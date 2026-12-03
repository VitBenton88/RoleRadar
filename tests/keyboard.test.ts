import { describe, expect, it } from "vitest";
import { shortcutGroups } from "@/lib/keyboard";

describe("shortcutGroups", () => {
  it("groups the list shortcuts as navigate, triage, then undo", () => {
    expect(shortcutGroups(true)).toEqual([
      { label: "Navigate", keys: [["j/k", "move"], ["o", "open"]] },
      { label: "Triage", keys: [["x", "applied"], ["a", "queue"], ["d", "dismiss"], ["c", "closed"]] },
      { label: "Undo", keys: [["⌘Z", "undo"]] },
    ]);
  });

  it("labels undo Ctrl+Z off Apple platforms", () => {
    expect(shortcutGroups(false).at(-1)).toEqual({ label: "Undo", keys: [["Ctrl+Z", "undo"]] });
  });
});
