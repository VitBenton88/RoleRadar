import { undoKeyLabel } from "@/lib/undo";

/** True while the user is typing in a field, where single-key shortcuts and Cmd/Ctrl+Z belong to the field. */
export const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

export type ShortcutGroup = { label: string; keys: [key: string, action: string][] };

/** The job list's shortcuts as the legend shows them, grouped by kind. */
export const shortcutGroups = (mac: boolean): ShortcutGroup[] => [
  { label: "Navigate", keys: [["j/k", "move"], ["o", "open"]] },
  { label: "Triage", keys: [["x", "applied"], ["a", "queue"], ["d", "dismiss"], ["c", "closed"]] },
  { label: "Undo", keys: [[undoKeyLabel(mac), "undo"]] },
];
