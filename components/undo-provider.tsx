"use client";

import { useRouter } from "next/navigation";
import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Kbd } from "@/components/ui/kbd";
import { isTyping } from "@/lib/keyboard";
import { restoreStatus } from "@/lib/job-status-client";
import { isMacPlatform, isUndoKey, popEntry, pushEntry, restoredLabel, undoKeyLabel, type UndoEntry } from "@/lib/undo";

/** How long an undoable action's toast stays up. */
export const ACTION_MS = 6000;
const RESTORED_MS = 2000;
const FLASH_MS = 3000;

type Toast = { id: number; text: string; undoable: boolean; ms: number };
/** The job undo just restored: the first list showing it claims the token, then highlights and focuses its row. */
type Flash = { jobId: number; token: number };

/**
 * The undo actions. They never change after mount, so components that only push or save don't re-render
 * when the toast or the flash changes: those have their own contexts below.
 */
type UndoActions = {
  /** Record a saved, undoable change (call after the server confirmed it). */
  push: (entry: UndoEntry) => void;
  /** Jobs with a save in flight, shared by every list on the page so one job can't be saved twice at once. */
  saving: Set<number>;
  /** True for the first list to ask about this flash; several lists can show the job, but only one takes focus. */
  claimFlash: (token: number) => boolean;
  undo: () => Promise<void>;
};

type ToastState = { toast: Toast | null; closeToast: () => void };

const ActionsCtx = createContext<UndoActions>({
  push: () => {},
  saving: new Set(),
  claimFlash: () => false,
  undo: async () => {},
});
const FlashCtx = createContext<Flash | null>(null);
const ToastCtx = createContext<ToastState>({ toast: null, closeToast: () => {} });

export const useUndo = () => useContext(ActionsCtx);
/** The job undo just restored, for the lists to highlight. */
export const useUndoFlash = () => useContext(FlashCtx);
const useUndoToast = () => useContext(ToastCtx);

const platform = () =>
  (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform;

const noSubscribe = () => () => {};

/** Apple keyboard? False on the server and the first render, so hydration matches. */
export function useIsMac(): boolean {
  return useSyncExternalStore(noSubscribe, () => isMacPlatform(platform()), () => false);
}

/**
 * Page-wide undo for job status changes: a stack of the last few changes, Cmd/Ctrl+Z, and the toast.
 * Undo is applied on the server (only if the job hasn't changed since), so it works after navigating too.
 */
export function UndoProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const stack = useRef<UndoEntry[]>([]);
  /** Toast ids and flash tokens: each one new, so a stale timer or claim can't match it. */
  const nextId = useRef(0);
  const running = useRef(false);
  const claimed = useRef(-1);
  const [saving] = useState(() => new Set<number>());
  const [toast, setToast] = useState<Toast | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);

  const show = useCallback((text: string, undoable: boolean, ms: number) => {
    setToast({ id: ++nextId.current, text, undoable, ms });
  }, []);

  const push = useCallback(
    (entry: UndoEntry) => {
      stack.current = pushEntry(stack.current, entry);
      show(entry.label, true, ACTION_MS);
    },
    [show],
  );

  const undo = useCallback(async () => {
    // One at a time, and never while a save is in flight (it could be the very change being undone).
    if (running.current || saving.size > 0) return;
    const popped = popEntry(stack.current);
    if (!popped) return;
    const [entry, rest] = popped;
    stack.current = rest;
    running.current = true;
    saving.add(entry.jobId);
    const result = await restoreStatus(entry.jobId, entry.prev, entry.next);
    saving.delete(entry.jobId);
    running.current = false;

    if (result === "ok") {
      entry.restoreLocal?.();
      const token = ++nextId.current;
      setFlash({ jobId: entry.jobId, token });
      setTimeout(() => setFlash((f) => (f?.token === token ? null : f)), FLASH_MS);
      show(restoredLabel(entry.title, stack.current.length), false, RESTORED_MS);
      startTransition(() => router.refresh());
    } else if (result === "conflict") {
      show(`Couldn't undo "${entry.title}": it changed since.`, false, ACTION_MS);
    } else {
      stack.current = pushEntry(stack.current, entry);
      show(`Couldn't undo "${entry.title}". Try again.`, false, ACTION_MS);
    }
  }, [router, saving, show]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // In a text field, Cmd/Ctrl+Z is the field's own undo.
      if (isTyping(e.target) || !isUndoKey(e, isMacPlatform(platform()))) return;
      if (stack.current.length === 0) return;
      e.preventDefault();
      void undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo]);

  const claimFlash = useCallback((token: number) => {
    if (claimed.current === token) return false;
    claimed.current = token;
    return true;
  }, []);

  const closeToast = useCallback(() => setToast(null), []);

  const actions = useMemo(() => ({ push, saving, claimFlash, undo }), [push, saving, claimFlash, undo]);
  const toastState = useMemo(() => ({ toast, closeToast }), [toast, closeToast]);
  return (
    <ActionsCtx.Provider value={actions}>
      <FlashCtx.Provider value={flash}>
        <ToastCtx.Provider value={toastState}>{children}</ToastCtx.Provider>
      </FlashCtx.Provider>
    </ActionsCtx.Provider>
  );
}

/** The undo toast: always-mounted live region; one message at a time, paused while hovered or focused. */
export function UndoToast() {
  const { toast, closeToast } = useUndoToast();
  const { undo } = useUndo();
  const mac = useIsMac();

  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="contents">
      {/* Keyed per toast, so each one starts unpaused: a removed button doesn't reliably fire blur or mouseleave. */}
      {toast && <ToastMessage key={toast.id} toast={toast} mac={mac} onClose={closeToast} onUndo={() => void undo()} />}
    </div>
  );
}

function ToastMessage({ toast, mac, onClose, onUndo }: { toast: Toast; mac: boolean; onClose: () => void; onUndo: () => void }) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const t = setTimeout(onClose, toast.ms);
    return () => clearTimeout(t);
  }, [toast.ms, paused, onClose]);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex max-w-full items-center gap-3 rounded-full bg-foreground py-2 pr-2 pl-4 text-sm text-background shadow-xl ring-1 ring-black/10 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
    >
      <span className="max-w-[28ch] truncate sm:max-w-[48ch]">{toast.text}</span>
      {toast.undoable ? (
        <button
          type="button"
          onClick={onUndo}
          className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 font-semibold text-emerald-400 hover:bg-background/15 focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:outline-none dark:text-emerald-700 dark:focus-visible:ring-emerald-700"
        >
          Undo
          <Kbd className="hidden h-auto border-b border-background/25 bg-background/10 font-normal text-background/70 sm:inline-flex">
            {undoKeyLabel(mac)}
          </Kbd>
        </button>
      ) : (
        <span className="pr-2" />
      )}
    </div>
  );
}
