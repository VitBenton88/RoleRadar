"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { SOURCE_CATALOG, type SourceEntry } from "@/lib/source-catalog";
import { cn } from "@/lib/utils";

const GROUPS = [
  { id: "company", title: "Company boards", note: "Turning one off also stops closing its postings that come down." },
  { id: "board", title: "Job boards", note: null },
] as const;

export function SourcesCard({
  enabled,
  missingKeys,
}: {
  enabled: Record<string, boolean>;
  missingKeys: Record<string, string[]>;
}) {
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Job sources</CardTitle>
        <CardDescription>Choose where RoleRadar looks for jobs. A change applies from that source&apos;s next run.</CardDescription>
      </CardHeader>
      <CardContent>
        {GROUPS.map((g, i) => (
          <div
            key={g.id}
            role="group"
            aria-labelledby={`grp-${g.id}`}
            aria-describedby={g.note ? `grp-${g.id}-note` : undefined}
            className={cn(i > 0 && "mt-6 border-t pt-6")}
          >
            <h3 id={`grp-${g.id}`} className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {g.title}
            </h3>
            {g.note && (
              <p id={`grp-${g.id}-note`} className="mt-1 text-sm text-muted-foreground">
                {g.note}
              </p>
            )}
            <ul className="mt-2 divide-y">
              {SOURCE_CATALOG.filter((s) => s.group === g.id).map((s) => (
                <SourceToggle key={s.name} source={s} initial={enabled[s.name] ?? s.defaultOn} missingKeys={missingKeys[s.name] ?? []} />
              ))}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function SourceToggle({ source, initial, missingKeys }: { source: SourceEntry; initial: boolean; missingKeys: string[] }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `src-${source.name}`;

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
        body: JSON.stringify({ source: source.name, enabled: next }),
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
    <li className="py-3">
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span className="space-y-1">
          <span id={`${id}-label`} className="block text-sm font-medium">
            {source.label}
          </span>
          <span id={`${id}-desc`} className="block text-sm text-muted-foreground">
            {source.description}
          </span>
        </span>
        <Switch
          id={id}
          checked={enabled}
          onCheckedChange={(next) => void toggle(next)}
          aria-labelledby={`${id}-label`}
          aria-disabled={saving}
          aria-busy={saving}
          aria-describedby={`${id}-desc ${id}-status`}
        />
      </label>
      <p id={`${id}-status`} role="status" className="mt-2 text-sm empty:mt-0">
        {error ? (
          <span className="text-destructive">{error}</span>
        ) : enabled && missingKeys.length > 0 ? (
          <span className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>Add {missingKeys.join(" and ")} to .env.local, then restart the worker.</span>
          </span>
        ) : null}
      </p>
    </li>
  );
}
