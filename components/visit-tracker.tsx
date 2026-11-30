"use client";

import { useEffect } from "react";

// Survives React StrictMode's dev-only unmount/remount so that doesn't count as leaving.
let pendingLeave: ReturnType<typeof setTimeout> | undefined;

/**
 * Records the dashboard visit when you leave it (navigate away, close or hide the tab), so the
 * "new since last visit" list stays put while you're reading it. The visit is stamped with the
 * page's render time so jobs that arrive while it's open are still new next time.
 */
export function VisitTracker({ renderedAt }: { renderedAt: number }) {
  useEffect(() => {
    clearTimeout(pendingLeave);
    let sent = false;
    const mark = () => {
      if (sent) return;
      sent = true;
      navigator.sendBeacon("/api/visit", new Blob([JSON.stringify({ renderedAt })], { type: "application/json" }));
    };
    const onHide = () => document.visibilityState === "hidden" && mark();
    window.addEventListener("pagehide", mark);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", mark);
      document.removeEventListener("visibilitychange", onHide);
      pendingLeave = setTimeout(mark, 0); // cancelled if this was only a StrictMode remount
    };
  }, [renderedAt]);
  return null;
}
