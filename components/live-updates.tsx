"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { decideUpdate, newJobsLabel, type LiveSnapshot } from "@/lib/live-state";

/**
 * Listens to /api/live. Worker activity (runs, activity log) refreshes the page quietly; changes to
 * job lists wait behind a "N new jobs · Show" bar, so the list never reorders while you're reading it.
 */
export function LiveUpdates() {
  const router = useRouter();
  // The query counts as a different page too (e.g. the dashboard's ?page=).
  const query = useSearchParams().toString();
  const pathname = usePathname() + (query ? `?${query}` : "");
  /** The snapshot the page on screen was rendered from (as near as we can tell). */
  const shown = useRef<LiveSnapshot | null>(null);
  const latest = useRef<LiveSnapshot | null>(null);
  /** New-job count for the bar, or null when the page is up to date. */
  const [pending, setPending] = useState<number | null>(null);
  const [path, setPath] = useState(pathname);

  // Navigating renders fresh server data, so whatever was pending is now on screen.
  if (path !== pathname) {
    setPath(pathname);
    setPending(null);
  }
  useEffect(() => {
    shown.current = latest.current;
  }, [pathname]);

  useEffect(() => {
    const source = new EventSource("/api/live");
    source.onmessage = (e) => {
      let next: LiveSnapshot;
      try {
        next = JSON.parse(e.data);
      } catch {
        return;
      }
      latest.current = next;
      const base = shown.current;
      if (!base) {
        shown.current = next;
        return;
      }
      const { pending, refresh } = decideUpdate(base, next);
      setPending(pending);
      if (refresh) {
        shown.current = next;
        startTransition(() => router.refresh());
      }
    };
    return () => source.close();
  }, [router]);

  function show() {
    shown.current = latest.current;
    setPending(null);
    startTransition(() => router.refresh());
  }

  return (
    <div role="status" aria-live="polite" className="contents">
      {pending !== null && (
        <button
          type="button"
          onClick={show}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm text-background shadow-xl ring-1 ring-black/10 transition-opacity hover:opacity-90"
        >
          <span aria-hidden className="size-1.5 rounded-full bg-emerald-500" />
          <span className="font-medium">{newJobsLabel(pending)}</span>
          <span className="text-background/50">·</span>
          <span className="font-semibold text-emerald-400 underline-offset-4 dark:text-emerald-700">Show</span>
        </button>
      )}
    </div>
  );
}
