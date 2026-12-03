/** Pure pieces of Cmd/Ctrl+Z undo for job status changes (the provider is components/undo-provider.tsx). */
import type { JobStatus, PatchableStatus, RestorableStatus } from "@/lib/statuses";

export const UNDO_LIMIT = 10;

export type UndoEntry = {
  key: number;
  jobId: number;
  title: string;
  /** What the job was before the action: undo puts it back exactly. */
  prev: { status: RestorableStatus; appliedAt: number | null };
  /** What the action set; undo only applies if the job is still this. */
  next: PatchableStatus;
  label: string;
  /** Puts the row back in the list that made the change, if that list is still on screen. */
  restoreLocal?: () => void;
};

/** Newest last; past the limit the oldest is dropped. */
export function pushEntry<T>(stack: readonly T[], entry: T, limit: number = UNDO_LIMIT): T[] {
  return [...stack, entry].slice(-limit);
}

export function popEntry<T>(stack: readonly T[]): [T, T[]] | null {
  if (stack.length === 0) return null;
  return [stack[stack.length - 1], stack.slice(0, -1)];
}

/**
 * The toast for a status change, or null when it isn't undoable: opening a job (new → seen) is a side effect,
 * not a decision, and an action on a closed job isn't undoable (undo can reopen a job, never close one).
 */
export function undoLabel(prev: JobStatus, next: PatchableStatus, title: string): string | null {
  if (prev === "closed" || prev === next) return null;
  if (next === "closed") return `Marked "${title}" closed`;
  if (next === "dismissed") return `Dismissed "${title}"`;
  if (next === "applied") return `Marked "${title}" applied`;
  if (next === "queued") return `Queued "${title}"`;
  if (prev === "applied") return `Unmarked "${title}" as applied`;
  if (prev === "queued") return `Removed "${title}" from queue`;
  return null;
}

export function restoredLabel(title: string, remaining: number): string {
  return remaining > 0 ? `Restored "${title}" · ${remaining} more to undo` : `Restored "${title}"`;
}

type KeyLike = { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; repeat: boolean };

/** Cmd+Z on Apple platforms, Ctrl+Z elsewhere. Shift+Z (redo), Alt and held keys don't count. */
export function isUndoKey(e: KeyLike, mac: boolean): boolean {
  if (e.key.toLowerCase() !== "z" || e.shiftKey || e.altKey || e.repeat) return false;
  return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

export const isMacPlatform = (platform: string) => /mac|iphone|ipad|ipod/i.test(platform);

export const undoKeyLabel = (mac: boolean) => (mac ? "⌘Z" : "Ctrl+Z");
