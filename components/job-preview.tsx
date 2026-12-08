"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ExternalLink, Maximize2, MoreHorizontal } from "lucide-react";
import { FreshMatchChip } from "@/components/fresh-match-chip";
import { GovChip } from "@/components/gov-chip";
import { LocChip } from "@/components/loc-chip";
import { PriorityChip } from "@/components/priority-chip";
import { ScoreBadge } from "@/components/score-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { JobListItem, JobPreview } from "@/lib/repo/jobs";
import { formatDateTime, timeAgo } from "@/lib/format";
import { isGovJob } from "@/lib/gov";
import { fetchPreview } from "@/lib/job-status-client";
import { isFreshMatch, isPriorityJob } from "@/lib/match";
import { canMarkClosed } from "@/lib/statuses";
import { cn } from "@/lib/utils";

/**
 * Loaded previews for this list, keyed by job id and score: a job scored since its last preview loads again.
 * Failed loads aren't kept, so reopening retries.
 */
export type PreviewCache = Map<string, JobPreview>;

export type PreviewActions = {
  onQueue: () => void;
  onToggleApplied: () => void;
  onDismiss: () => void;
  onClosed: () => void;
};

/**
 * A job's fit notes and the start of its description, without leaving the list. The header comes from the row,
 * so it shows at once; the rest loads. Every action closes the dialog (the caller does that).
 */
export function JobPreviewDialog({
  job,
  now,
  cache,
  onClose,
  finalFocus,
  actions,
}: {
  job: JobListItem | null;
  now: number;
  cache: PreviewCache;
  onClose: () => void;
  finalFocus: () => HTMLElement | boolean;
  actions: PreviewActions;
}) {
  // The last job shown, so the dialog keeps its content while it animates closed.
  const [shown, setShown] = useState(job);
  if (job && job !== shown) setShown(job);
  const current = job ?? shown;

  return (
    <Dialog open={job !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        finalFocus={finalFocus}
        className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 motion-reduce:animate-none sm:max-w-xl"
      >
        {current && (
          <>
            <PreviewHeader job={current} now={now} />
            <PreviewBody key={`${current.id}:${current.score}`} job={current} cache={cache} />
            <PreviewFooter job={current} actions={actions} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PreviewHeader({ job, now }: { job: JobListItem; now: number }) {
  const priority = isPriorityJob(job, now);
  return (
    <div className="flex shrink-0 items-start gap-3 border-b border-border/60 py-4 pr-20 pl-6 sm:pl-8">
      {/* Beside the dialog's close button (top-2 right-2). */}
      <Link
        href={`/jobs/${job.id}`}
        aria-label="Full details"
        title="Full details"
        className={buttonVariants({ variant: "ghost", size: "icon-sm", className: "absolute top-2 right-10 text-muted-foreground" })}
      >
        <Maximize2 />
      </Link>
      <ScoreBadge score={job.score} />
      <div className="min-w-0 flex-1">
        <DialogTitle className="text-base leading-snug font-semibold">{job.title}</DialogTitle>
        <DialogDescription className="mt-1 text-xs">
          {job.company} · {job.locationText || "Location not stated"}
        </DialogDescription>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {isGovJob(job) && <GovChip />}
          {priority ? (
            <PriorityChip locationText={job.locationText} />
          ) : (
            <>
              {job.locClass !== "remote_us" && <LocChip locClass={job.locClass} title={job.locationText} />}
              {isFreshMatch(job, now) && <FreshMatchChip />}
            </>
          )}
          <span title={job.postedAt ? `Posted ${formatDateTime(job.postedAt)}` : undefined}>
            {timeAgo(job.postedAt ?? job.firstSeenAt, now)}
          </span>
          {job.salary && <span className="font-mono">{job.salary}</span>}
        </div>
      </div>
    </div>
  );
}

/** Keyed by job and score by the caller, so a different job (or a rescore) starts from its own state. */
function PreviewBody({ job, cache }: { job: JobListItem; cache: PreviewCache }) {
  const key = `${job.id}:${job.score}`;
  const [preview, setPreview] = useState<JobPreview | "error" | null>(() => cache.get(key) ?? null);

  useEffect(() => {
    if (preview) return;
    const ac = new AbortController();
    void fetchPreview(job.id, ac.signal).then((p) => {
      if (ac.signal.aborted) return;
      if (p) cache.set(key, p);
      setPreview(p ?? "error");
    });
    return () => ac.abort();
  }, [preview, job.id, key, cache]);

  return (
    <div aria-busy={preview === null} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-4 sm:px-8">
      {preview === null ? (
        <>
          <span className="sr-only">Loading preview…</span>
          <div aria-hidden className="space-y-2">
            {["w-4/5", "w-3/5", "w-full", "w-11/12", "w-2/3"].map((w) => (
              <div key={w} className={cn("h-3.5 animate-pulse rounded bg-muted motion-reduce:animate-none", w)} />
            ))}
          </div>
        </>
      ) : preview === "error" ? (
        <p className="text-sm text-muted-foreground">Couldn&apos;t load the preview. Open the full details instead.</p>
      ) : (
        <>
          <FitNotes preview={preview} scored={job.score !== null} />
          <section aria-labelledby="preview-desc" className="space-y-1">
            <h3 id="preview-desc" className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Description
            </h3>
            <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/90">
              {preview.excerpt || "No description in the feed. Open the posting to read it."}
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function FitNotes({ preview, scored }: { preview: JobPreview; scored: boolean }) {
  if (!scored || preview.reasons === null) {
    return <p className="text-sm text-muted-foreground">Not scored yet. The worker scores new jobs after each check.</p>;
  }
  return (
    <>
      {preview.reasons.length > 0 && (
        <section aria-labelledby="preview-fit" className="space-y-1">
          <h3 id="preview-fit" className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Why it fits
          </h3>
          <Bullets items={preview.reasons} />
        </section>
      )}
      {preview.redFlags && preview.redFlags.length > 0 && (
        <section aria-labelledby="preview-flags" className="space-y-1">
          <h3 id="preview-flags" className="text-xs font-medium tracking-wide text-destructive uppercase">
            Red flags
          </h3>
          <Bullets items={preview.redFlags} />
        </section>
      )}
    </>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {items.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ul>
  );
}

/**
 * Two groups: the "not this one" actions on the left (Dismiss, and Closed behind ⋯ since it's rare), the positive
 * ones on the right, the posting last as the primary one. On phones the posting gets its own full-width row.
 */
function PreviewFooter({ job, actions }: { job: JobListItem; actions: PreviewActions }) {
  const applied = job.status === "applied";
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border/60 bg-muted/40 p-3 sm:px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex min-w-0 items-center gap-1">
        {job.status !== "dismissed" && (
          <Button size="sm" variant="ghost" aria-label={`Dismiss ${job.title}`} onClick={actions.onDismiss}>
            Dismiss
          </Button>
        )}
        {canMarkClosed(job.status) && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button size="icon-sm" variant="ghost" aria-label="More actions" title="More actions" className="text-muted-foreground" />}
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-auto">
              <DropdownMenuItem onClick={actions.onClosed}>Mark posting closed</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
        {job.status !== "queued" && !applied && (
          <Button size="sm" variant="outline" aria-label={`Queue ${job.title}`} onClick={actions.onQueue}>
            Queue
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          aria-label={applied ? `Applied: ${job.title}. Activate to undo` : `Mark applied: ${job.title}`}
          onClick={actions.onToggleApplied}
          className={cn(applied && "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:border-emerald-400/30 dark:text-emerald-400")}
        >
          <Check data-icon="inline-start" />
          {applied ? "Applied" : "Mark applied"}
        </Button>
      </div>
      <a
        href={job.applyUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({ size: "sm", className: "order-last w-full sm:order-none sm:w-auto" })}
      >
        Open posting
        <ExternalLink data-icon="inline-end" />
      </a>
    </div>
  );
}
