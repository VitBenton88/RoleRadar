"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUndo } from "@/components/undo-provider";
import { patchStatus } from "@/lib/job-status-client";
import type { JobStatus } from "@/lib/statuses";
import { undoLabel } from "@/lib/undo";

/**
 * "Posting closed" ↔ "You marked this posting closed · Reopen" for one job: for dead postings a feed still lists.
 * Like AppliedToggle: one button whose label changes, so keyboard focus stays on it.
 */
export function ClosedToggle({ id, title, status }: { id: number; title: string; status: JobStatus }) {
  const router = useRouter();
  const undo = useUndo();
  const [state, setState] = useState(status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const alive = useRef(false);
  const closed = state === "closed";

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function toggle() {
    if (busy || undo.saving.has(id)) return;
    const next = closed ? "seen" : "closed";
    const before = state;
    undo.saving.add(id);
    setBusy(true);
    setError(null);
    setState(next);
    const ok = await patchStatus(id, next);
    undo.saving.delete(id);
    setBusy(false);
    if (!ok) {
      setState(before);
      setError(next === "closed" ? "Couldn't mark it closed. Try again." : "Couldn't reopen it. Try again.");
      return;
    }
    if (next === "closed") {
      // Opening this page already marked a new job seen, so that's what undo goes back to.
      const prev = before === "new" ? "seen" : before;
      const label = undoLabel(prev, "closed", title);
      // prev can't be "closed" here; checking it narrows the type to what undo can restore.
      if (label && prev !== "closed" && prev !== "applied") {
        undo.push({
          jobId: id,
          title,
          prev: { status: prev, appliedAt: null },
          next: "closed",
          label,
          restoreLocal: () => {
            if (!alive.current) return;
            setState(prev);
            button.current?.focus();
          },
        });
      }
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex items-center gap-2">
      {closed && <span className="text-sm text-muted-foreground">You marked this posting closed</span>}
      <Button
        ref={button}
        variant={closed ? "ghost" : "outline"}
        size={closed ? "sm" : "default"}
        onClick={toggle}
        aria-disabled={busy}
        title={closed ? undefined : "The posting is gone, e.g. a feed still lists a filled job"}
      >
        {closed ? (
          "Reopen"
        ) : (
          <>
            <Ban aria-hidden /> Posting closed
          </>
        )}
      </Button>
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
