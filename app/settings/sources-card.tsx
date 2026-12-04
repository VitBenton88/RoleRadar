"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

export function SourcesCard({ initialEnabled, missingKeys }: { initialEnabled: boolean; missingKeys: string[] }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    // aria-disabled rather than disabled while saving, so keyboard focus stays on the switch.
    if (saving) return;
    const prev = enabled;
    setEnabled(next);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ govJobsEnabled: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      startTransition(() => router.refresh());
    } catch (err) {
      setEnabled(prev);
      setError(err instanceof TypeError ? "Couldn't reach the app. Is it still running?" : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Job sources</CardTitle>
        <CardDescription>Feeds beyond the default boards.</CardDescription>
      </CardHeader>
      <CardContent>
        <label htmlFor="gov-jobs" className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
          <span className="space-y-1">
            <span id="gov-jobs-label" className="block text-sm font-medium">
              Government jobs
            </span>
            <span id="gov-jobs-desc" className="block text-sm text-muted-foreground">
              Fetch federal jobs from USAJOBS once a day.
            </span>
          </span>
          <Switch
            id="gov-jobs"
            checked={enabled}
            onCheckedChange={(next) => void toggle(next)}
            aria-labelledby="gov-jobs-label"
            aria-disabled={saving}
            aria-busy={saving}
            aria-describedby="gov-jobs-desc gov-jobs-status"
          />
        </label>
        <p id="gov-jobs-status" role="status" className="mt-2 text-sm empty:mt-0">
          {error ? (
            <span className="text-destructive">{error}</span>
          ) : enabled && missingKeys.length > 0 ? (
            <span className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                Add {missingKeys.join(" and ")} to .env.local, then restart the worker.
              </span>
            </span>
          ) : enabled ? (
            <span className="text-muted-foreground">Runs daily at 7am. Restart the worker to fetch now.</span>
          ) : null}
        </p>
      </CardContent>
    </Card>
  );
}
