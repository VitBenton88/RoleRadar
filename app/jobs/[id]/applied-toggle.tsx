"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { Check } from "lucide-react";
import { formatDay } from "@/components/job-list";
import { Button } from "@/components/ui/button";

/**
 * "Mark applied" ↔ "Applied Nov 30 · Undo" for one job. One button whose label changes, so keyboard
 * focus stays on it, and aria-disabled (not disabled) while saving so focus isn't dropped.
 */
export function AppliedToggle({ id, applied, appliedAt }: { id: number; applied: boolean; appliedAt: number | null }) {
  const router = useRouter();
  const [state, setState] = useState({ applied, appliedAt });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function toggle() {
    if (busy) return;
    const next = !state.applied;
    const before = state;
    setBusy(true);
    setError(false);
    setState({ applied: next, appliedAt: next ? (state.appliedAt ?? Date.now()) : null });
    const res = await fetch(`/api/jobs/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: next ? "applied" : "seen" }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      setState(before);
      setError(true);
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex items-center gap-2">
      {state.applied && (
        <span className="inline-flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400">
          <Check className="size-4" strokeWidth={3} aria-hidden /> Applied {formatDay(state.appliedAt)}
        </span>
      )}
      <Button
        variant={state.applied ? "ghost" : "outline"}
        size={state.applied ? "sm" : "default"}
        onClick={toggle}
        aria-disabled={busy}
        aria-label={state.applied ? "Undo: mark as not applied" : undefined}
      >
        {state.applied ? (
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
