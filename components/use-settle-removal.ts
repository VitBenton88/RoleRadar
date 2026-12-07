"use client";

import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { clampFocus, settle } from "@/lib/job-list-state";
import type { JobListItem } from "@/lib/repo/jobs";

/** While the pointer or keyboard focus is on that row, wait this long and look again. */
const SETTLE_RETRY_MS = 1000;
/** Matches the row's opacity transition. */
const FADE_MS = 200;

/**
 * Delayed removal of a row from a job list: after a wait the row fades out, then leaves if the server no longer
 * lists it. Used for a job just marked applied, which stays (showing Applied) while its undo toast is up.
 */
export function useSettleRemoval({
  serverJobs,
  rows,
  touched,
  setJobs,
  setFocus,
}: {
  /** The list as the server last sent it. */
  serverJobs: JobListItem[];
  /** The rendered rows, by position in the list (see JobList). */
  rows: RefObject<(HTMLLIElement | null)[]>;
  /** Jobs changed during this visit; a row that settles is no longer one. */
  touched: RefObject<Set<number>>;
  setJobs: Dispatch<SetStateAction<JobListItem[]>>;
  setFocus: Dispatch<SetStateAction<number>>;
}) {
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  /** The rows fading out right now. */
  const [leaving, setLeaving] = useState<ReadonlySet<number>>(new Set());
  const mounted = useRef(false);
  /** A ref, not the prop: the timers fire renders later, and must see the server list as it is then. */
  const latestServerJobs = useRef(serverJobs);

  useEffect(() => {
    latestServerJobs.current = serverJobs;
  }, [serverJobs]);

  useEffect(() => {
    mounted.current = true;
    const pending = timers.current;
    return () => {
      mounted.current = false;
      for (const t of pending.values()) clearTimeout(t);
      pending.clear();
    };
  }, []);

  const stopLeaving = (id: number) =>
    setLeaving((s) => {
      if (!s.has(id)) return s;
      const next = new Set(s);
      next.delete(id);
      return next;
    });

  /** Stop a pending removal, including one already fading (an undo or key press then must leave the row visible). */
  function cancel(id: number) {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    stopLeaving(id);
  }

  /** Remove the row after it has faded out; keep the shortcut focus on the same job (or the last one). */
  function remove(id: number, at: number, rowCount: number) {
    timers.current.delete(id);
    if (!mounted.current) return;
    stopLeaving(id);
    touched.current.delete(id);
    const serverNow = latestServerJobs.current;
    setJobs((js) => settle(js, serverNow, id));
    if (at >= 0) setFocus((f) => (f > at ? f - 1 : clampFocus(f, rowCount - 1)));
  }

  /** The wait is over: fade the row out, unless you're on it (look again later) or the server still lists it. */
  function trySettle(id: number) {
    timers.current.delete(id);
    if (!mounted.current) return;
    // Stale entries can trail the array after the list shrank, so only rows still in the page count.
    const live = rows.current.filter((r): r is HTMLLIElement => r !== null && r.isConnected);
    const at = live.findIndex((r) => r.dataset.jobId === String(id));
    const row = live[at];
    // Touch screens leave :hover on the last thing tapped, so only a real pointer's hover counts.
    const hovered = window.matchMedia("(hover: hover)").matches && row?.matches(":hover");
    if (row && (hovered || row.querySelector(":focus-visible"))) {
      schedule(id, SETTLE_RETRY_MS);
      return;
    }
    if (row && latestServerJobs.current.some((j) => j.id === id)) {
      // It belongs in this list (e.g. the Applied tab): nothing to remove.
      touched.current.delete(id);
      return;
    }
    setLeaving((s) => new Set(s).add(id));
    timers.current.set(
      id,
      setTimeout(() => remove(id, at, live.length), FADE_MS),
    );
  }

  /** After `ms`, fade the row out and drop it if the server no longer lists it. Never while you're on that row. */
  function schedule(id: number, ms: number) {
    cancel(id);
    timers.current.set(
      id,
      setTimeout(() => trySettle(id), ms),
    );
  }

  return { leaving, schedule, cancel };
}
