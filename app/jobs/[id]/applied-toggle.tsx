"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { formatDay } from "@/lib/format";
import { patchStatus } from "@/lib/job-status-client";
import { Button } from "@/components/ui/button";
import { useUndo } from "@/components/undo-provider";
import type { JobStatus } from "@/lib/statuses";
import { undoLabel } from "@/lib/undo";

/**
 * "Mark applied" ↔ "Applied Nov 30 · Undo" for one job. One button whose label changes, so keyboard
 * focus stays on it, and aria-disabled (not disabled) while saving so focus isn't dropped.
 */
export function AppliedToggle({
  id,
  title,
  status,
  appliedAt,
}: {
  id: number;
  title: string;
  status: JobStatus;
  appliedAt: number | null;
}) {
  const router = useRouter();
  const undo = useUndo();
  const [state, setState] = useState({ status, appliedAt });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const alive = useRef(false);
  const applied = state.status === "applied";

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function toggle() {
    if (busy || undo.saving.has(id)) return;
    const next = applied ? "seen" : "applied";
    const before = state;
    undo.saving.add(id);
    setBusy(true);
    setError(false);
    setState({ status: next, appliedAt: next === "applied" ? (state.appliedAt ?? Date.now()) : null });
    const ok = await patchStatus(id, next);
    undo.saving.delete(id);
    setBusy(false);
    if (!ok) {
      setState(before);
      setError(true);
      return;
    }
    // Opening this page already marked a new job seen, so that's what undo goes back to.
    const prev = { status: before.status === "new" ? ("seen" as const) : before.status, appliedAt: before.appliedAt };
    const label = undoLabel(prev.status, next, title);
    if (label && prev.status !== "closed") {
      undo.push({
        jobId: id,
        title,
        // Field by field, so the closed check above narrows status to what undo can restore.
        prev: { status: prev.status, appliedAt: prev.appliedAt },
        next,
        label,
        restoreLocal: () => {
          if (!alive.current) return;
          setState(prev);
          button.current?.focus();
        },
      });
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex items-center gap-2">
      {applied && (
        <span className="inline-flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
          <Check className="size-4" strokeWidth={3} aria-hidden /> Applied {formatDay(state.appliedAt)}
        </span>
      )}
      <Button
        ref={button}
        variant={applied ? "ghost" : "outline"}
        size={applied ? "sm" : "default"}
        onClick={toggle}
        aria-disabled={busy}
        aria-label={applied ? "Undo: mark as not applied" : undefined}
      >
        {applied ? (
          "Undo"
        ) : (
          <>
            <Check aria-hidden /> Mark applied
          </>
        )}
      </Button>
      {error && (
        <span role="alert" className="text-sm text-destructive">
          Couldn&apos;t save. Try again.
        </span>
      )}
    </div>
  );
}
