"use client";

import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown when a page fails to render (e.g. the database is unavailable). */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const detail = error instanceof Error && error.message ? error.message : null;
  return (
    <div className="mx-auto max-w-md space-y-4 py-16 text-center">
      <AlertCircle className="mx-auto size-8 text-destructive" aria-hidden />
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">
        The page couldn&apos;t load. If the worker was migrating the database, trying again usually fixes it.
      </p>
      {detail && <p className="rounded-md bg-muted/50 p-3 font-mono text-xs text-muted-foreground">{detail}</p>}
      <Button onClick={() => retry()}>Try again</Button>
    </div>
  );
}
