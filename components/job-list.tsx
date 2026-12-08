"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Eye } from "lucide-react";
import { FreshMatchChip } from "@/components/fresh-match-chip";
import { GovChip } from "@/components/gov-chip";
import { JobPreviewDialog, type PreviewCache } from "@/components/job-preview";
import { LocChip } from "@/components/loc-chip";
import { PriorityChip } from "@/components/priority-chip";
import { SCORE_COL, ScoreBadge } from "@/components/score-badge";
import { ACTION_MS, useUndo, useUndoFlash } from "@/components/undo-provider";
import { useSettleRemoval } from "@/components/use-settle-removal";
import { Button } from "@/components/ui/button";
import type { JobListItem } from "@/lib/repo/jobs";
import { applyLocal, clampFocus, leavesList, mergeFromServer, opensForward, restoreJob } from "@/lib/job-list-state";
import { canMarkClosed, type PatchableStatus } from "@/lib/statuses";
import { formatDateTime, formatDay, timeAgo } from "@/lib/format";
import { isGovJob } from "@/lib/gov";
import { markSeen, patchStatus } from "@/lib/job-status-client";
import { isTyping } from "@/lib/keyboard";
import { isFreshMatch, isPriorityJob } from "@/lib/match";
import { buildUndoEntry } from "@/lib/undo";
import { cn } from "@/lib/utils";

/** The title link of a row: where keyboard focus goes when j/k moves, so screen readers announce the job. */
const rowLink = (row: HTMLLIElement | null | undefined) => row?.querySelector<HTMLAnchorElement>("a[data-row-link]");

/**
 * A job marked applied stays, showing Applied, as long as its undo toast shows (so the row leaves when the Undo
 * button goes away), then leaves lists that don't show applied jobs.
 */
const SETTLE_MS = ACTION_MS;
/** How long a row restored by undo stays ringed. */
const RING_MS = 1200;

/** A row's background: violet for priority jobs, stronger on the row the shortcuts act on. */
const ROW_BG = {
  priority: {
    focused: "bg-violet-500/15 dark:bg-violet-400/20",
    idle: "bg-violet-500/[0.07] hover:bg-violet-500/[0.12] dark:bg-violet-400/10 dark:hover:bg-violet-400/[0.16]",
  },
  normal: { focused: "bg-muted/60", idle: "hover:bg-muted/30" },
} as const;

export function JobList({
  jobs: initial,
  now,
  keyboard = false,
  queueActions = false,
  empty,
}: {
  jobs: JobListItem[];
  now: number;
  keyboard?: boolean;
  /** Rows get "Mark applied" / "Remove" buttons and leave the list when either is used. */
  queueActions?: boolean;
  empty: string;
}) {
  const router = useRouter();
  const [jobs, setJobs] = useState(initial);
  /** The `jobs` prop as of the last render: when it changes, fresh server data has arrived (see below). */
  const [lastInitial, setLastInitial] = useState(initial);
  const [focusState, setFocus] = useState(0);
  /** The row the shortcuts act on; a refresh can shrink the list under it. */
  const focus = clampFocus(focusState, jobs.length);
  const [error, setError] = useState<string | null>(null);
  /**
   * Each row's <li>, by its position in `jobs` (the column-label <li> isn't registered). The array isn't trimmed
   * when the list shrinks, so entries past the end can be stale.
   */
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  /** Jobs changed during this visit: they stay in the list even if fresh server data no longer includes them. */
  const touched = useRef(new Set<number>());
  const undo = useUndo();
  const flash = useUndoFlash();
  /** One save per job at a time (shared with every list on the page), so quick double toggles can't land out of order. */
  const saving = undo.saving;
  /** Undo can fire after this list is gone (e.g. its section emptied); then it must not touch state. */
  const alive = useRef(false);
  /** The row undo just restored, ringed for a moment. */
  const [ringId, setRingId] = useState<number | null>(null);
  const ringTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const settling = useSettleRemoval({ serverJobs: lastInitial, rows, touched, setJobs, setFocus });
  /** The job whose preview dialog is open. */
  const [previewId, setPreviewId] = useState<number | null>(null);
  const previewJob = jobs.find((j) => j.id === previewId) ?? null;
  /** The Preview button that opened the dialog, for focus to go back to. */
  const previewButton = useRef<HTMLButtonElement | null>(null);
  const [previewCache] = useState<PreviewCache>(() => new Map());

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(ringTimer.current);
    };
  }, []);

  // Fresh server data (after router.refresh or navigation) replaces the list, keeping rows you acted on.
  // Adjusting state during render when a prop changes, as React recommends instead of an effect.
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setJobs((local) => mergeFromServer(local, initial, touched.current));
  }
  // A previewed job that left the list closes its dialog, so an undo that brings the row back doesn't reopen it.
  if (previewId !== null && !previewJob) setPreviewId(null);

  /**
   * Apply a status change optimistically; undo just this job if the server didn't save it.
   * `implicit`: opening a new job, which marks it read only if the server still has it as new.
   */
  async function change(job: JobListItem, status: PatchableStatus, { implicit = false } = {}) {
    if (saving.has(job.id)) return;
    saving.add(job.id);
    settling.cancel(job.id);
    const leaves = leavesList(status, queueActions);
    // Where the row was, so a rollback or an undo puts it back in the same place.
    const index = jobs.findIndex((j) => j.id === job.id);
    setError(null);
    // Before the save, so a refresh that lands mid-save keeps the row.
    touched.current.add(job.id);
    setJobs((js) => applyLocal(js, job.id, status, { leaves, now: Date.now() }));
    if (leaves) setFocus((f) => clampFocus(f, jobs.length - 1));
    const ok = implicit ? await markSeen(job.id) : await patchStatus(job.id, status);
    saving.delete(job.id);
    if (!ok) {
      setJobs((js) => restoreJob(js, job, index));
      setError(`Couldn't save "${job.title}" as ${status}. Try again.`);
      return;
    }
    const entry = buildUndoEntry(job, job, status);
    if (entry) {
      undo.push({
        ...entry,
        restoreLocal: () => {
          if (!alive.current) return;
          settling.cancel(job.id);
          // Touched again, so a refresh doesn't drop the restored row before the server lists it.
          touched.current.add(job.id);
          setError(null);
          setJobs((js) => restoreJob(js, job, index));
        },
      });
    }
    if (status === "applied" && !leaves) settling.schedule(job.id, SETTLE_MS);
    // Other lists and counts on the page (and pages you go back to) pick up the change.
    startTransition(() => router.refresh());
  }

  function open(job: JobListItem, status: "seen" | "queued") {
    window.open(job.applyUrl, "_blank", "noopener,noreferrer");
    if (opensForward(job.status, status)) void change(job, status, { implicit: status === "seen" });
  }

  function toggleApplied(job: JobListItem) {
    void change(job, job.status === "applied" ? "seen" : "applied");
  }

  function dismiss(job: JobListItem) {
    void change(job, "dismissed");
  }

  /** The posting is dead (e.g. a feed still lists a filled job). Not for applied jobs, which keep their record. */
  function markClosed(job: JobListItem) {
    if (canMarkClosed(job.status)) void change(job, "closed");
  }

  /** Open a job's preview. Like opening its page, that marks a new job read. */
  function preview(job: JobListItem, i: number, button: HTMLButtonElement) {
    previewButton.current = button;
    // Kept in the list while you look at it, even if a refresh no longer lists it.
    touched.current.add(job.id);
    if (keyboard) setFocus(i);
    setPreviewId(job.id);
    if (opensForward(job.status, "seen")) void change(job, "seen", { implicit: true });
  }

  /** Close the dialog first, then act: the undo toast must not sit behind a modal dialog. */
  function fromPreview(act: (job: JobListItem) => void) {
    const job = previewJob;
    setPreviewId(null);
    if (job) act(job);
  }

  /** Back to the Preview button if its row is still listed, else the row the shortcuts act on, else the default. */
  function previewFinalFocus(): HTMLElement | boolean {
    const button = previewButton.current;
    if (button?.isConnected) return button;
    return rowLink(rows.current[clampFocus(focus, jobs.length)]) ?? true;
  }

  /** Move keyboard focus to row `i`'s title link, so screen readers announce the job, and scroll it into view. */
  function focusRow(i: number) {
    const row = rows.current[i];
    rowLink(row)?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }

  // After an undo, the first list showing the restored job highlights its row and puts focus there.
  useEffect(() => {
    if (!flash) return;
    const i = jobs.findIndex((j) => j.id === flash.jobId);
    if (i < 0) return;
    // Claimed inside the frame: if this effect re-runs first, the cancelled frame hasn't used up the claim.
    const frame = requestAnimationFrame(() => {
      // Not while a dialog holds the focus: the list behind it is inert.
      if (previewId !== null || !undo.claimFlash(flash.token)) return;
      if (keyboard) setFocus(i);
      setRingId(flash.jobId);
      focusRow(i);
      clearTimeout(ringTimer.current);
      ringTimer.current = setTimeout(() => setRingId((id) => (id === flash.jobId ? null : id)), RING_MS);
    });
    return () => cancelAnimationFrame(frame);
  }, [undo, flash, jobs, keyboard, previewId]);

  // No dependency array on purpose: the handler uses the latest jobs, focus and change(), so it's re-attached
  // after each render instead of keeping refs in sync. Adding a listener is cheap.
  useEffect(() => {
    // While a preview is open, its dialog has the keyboard.
    if (!keyboard || previewId !== null) return;
    const onKey = (e: KeyboardEvent) => {
      // Holding a key would otherwise dismiss job after job, or open tab after tab.
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const job = jobs[focus];
      const move = (to: number) => {
        e.preventDefault();
        const next = clampFocus(to, jobs.length);
        setFocus(next);
        focusRow(next);
      };
      if (e.key === "j") move(focus + 1);
      else if (e.key === "k") move(focus - 1);
      else if (job && e.key === "o") open(job, "seen");
      else if (job && e.key === "a") open(job, "queued");
      else if (job && e.key === "d") dismiss(job);
      else if (job && e.key === "x") toggleApplied(job);
      else if (job && e.key === "c") markClosed(job);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (jobs.length === 0) {
    return <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <>
    {error && (
      <p role="alert" className="mb-2 text-sm text-destructive">
        {error}
      </p>
    )}
    <ul className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/60 bg-card shadow-xs">
      {/* Column labels (desktop only). Hidden from screen readers: each badge says "Fit score N out of 100" itself.
          Same padding and gap as the rows (a priority row's border + padding adds up to the same), so "Fit" sits
          over the badges. Outside the jobs.map, so row indexes and refs are unaffected. */}
      {jobs.some((j) => j.score !== null) && (
        <li
          aria-hidden="true"
          className="hidden items-center gap-3 bg-muted/30 px-3 py-1.5 text-[11px] font-medium text-muted-foreground sm:flex sm:gap-4 sm:px-4"
        >
          <span title="How well the job matches your resume, 0 to 100" className={cn(SCORE_COL, "shrink-0 text-center")}>
            Fit
          </span>
          <span className="min-w-0 flex-1">Job</span>
        </li>
      )}
      {jobs.map((job, i) => {
        const priority = isPriorityJob(job, now);
        const focused = keyboard && i === focus;
        return (
          <li
            key={job.id}
            ref={(el) => {
              rows.current[i] = el;
            }}
            data-job-id={job.id}
            aria-current={focused ? "true" : undefined}
            // mousemove, not mouseenter: a row scrolled under a resting pointer by j/k mustn't steal the highlight.
            onMouseMove={() => keyboard && focus !== i && setFocus(i)}
            // Tabbing into a row (its Applied button, link or other buttons) makes it the row the shortcuts act on.
            onFocus={() => keyboard && focus !== i && setFocus(i)}
            className={cn(
              "group flex items-center gap-3 py-3 transition-[color,background-color,box-shadow,opacity] duration-200 motion-reduce:transition-none sm:gap-4",
              settling.leaving.has(job.id) && "pointer-events-none opacity-0",
              ringId === job.id && "ring-2 ring-emerald-500/50 ring-inset",
              // Priority rows: a real 4px violet border (the emerald focus stripe is an inset shadow, so both show),
              // with 4px less left padding so the content doesn't shift.
              priority ? "border-l-4 border-l-violet-500 pl-2 pr-3 sm:pl-3 sm:pr-4" : "px-3 sm:px-4",
              focused && "shadow-[inset_2px_0_0_var(--color-emerald-500)]",
              ROW_BG[priority ? "priority" : "normal"][focused ? "focused" : "idle"],
            )}
          >
            <ScoreBadge score={job.score} className={cn(job.status === "applied" && "opacity-50")} />
            <div className="min-w-0 flex-1">
              <Link
                href={`/jobs/${job.id}`}
                data-row-link
                className={cn(
                  "line-clamp-2 text-[15px] leading-snug text-foreground hover:underline underline-offset-4 sm:block sm:truncate sm:line-clamp-none",
                  job.status === "new" ? "font-semibold" : "font-normal",
                  job.status === "applied" && "text-muted-foreground line-through decoration-muted-foreground/60",
                )}
              >
                {job.title}
              </Link>
              <JobMeta job={job} priority={priority} now={now} />
            </div>
            {queueActions ? (
              <QueueButtons
                title={job.title}
                onApplied={() => void change(job, "applied")}
                onRemove={() => void change(job, "seen")}
                onClosed={() => markClosed(job)}
              />
            ) : (
              <AppliedButton applied={job.status === "applied"} title={job.title} onToggle={() => toggleApplied(job)} />
            )}
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`Preview ${job.title}`}
              title="Preview"
              onClick={(e) => preview(job, i, e.currentTarget)}
              className="relative inline-flex shrink-0 rounded-md p-2 text-muted-foreground transition-colors after:absolute after:-inset-1 after:content-[''] hover:bg-muted hover:text-foreground"
            >
              <Eye className="size-4" />
            </button>
            <a
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => opensForward(job.status, "seen") && void change(job, "seen", { implicit: true })}
              aria-label={`Open ${job.title} at ${job.company}`}
              className="hidden rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
            >
              <ExternalLink className="size-4" />
            </a>
          </li>
        );
      })}
    </ul>
    <JobPreviewDialog
      job={previewJob}
      now={now}
      cache={previewCache}
      onClose={() => setPreviewId(null)}
      finalFocus={previewFinalFocus}
      actions={{
        onQueue: () => fromPreview((job) => void change(job, "queued")),
        onToggleApplied: () => fromPreview(toggleApplied),
        onDismiss: () => fromPreview(dismiss),
        onClosed: () => fromPreview(markClosed),
      }}
    />
    </>
  );
}

/** The line under a job's title: company, chips, when it was posted, its status and sources. */
function JobMeta({ job, priority, now }: { job: JobListItem; priority: boolean; now: number }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span>{job.company}</span>
      {isGovJob(job) && <GovChip />}
      {priority ? (
        <PriorityChip locationText={job.locationText} />
      ) : (
        <>
          {/* Remote US is the norm; only the exceptions are worth a chip. */}
          {job.locClass !== "remote_us" && <LocChip locClass={job.locClass} title={job.locationText} />}
          {isFreshMatch(job, now) && <FreshMatchChip />}
        </>
      )}
      <span title={job.postedAt ? `Posted ${formatDateTime(job.postedAt)}` : undefined}>
        {timeAgo(job.postedAt ?? job.firstSeenAt, now)}
      </span>
      {job.status === "new" && (
        <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400">
          <span aria-hidden className="size-1.5 rounded-full bg-current" />
          Unread
        </span>
      )}
      {job.status === "seen" && <span className="text-muted-foreground">Read</span>}
      <span className="hidden font-mono text-[11px] sm:inline">{job.sources.join(" · ")}</span>
      {job.status === "queued" && <span className="text-amber-700 dark:text-amber-400">queued</span>}
      {job.status === "applied" && (
        <span className="text-emerald-700 dark:text-emerald-400">Applied {formatDay(job.appliedAt)}</span>
      )}
    </div>
  );
}

/** The Queued list's actions. Each one takes the job out of the queue. */
function QueueButtons({
  title,
  onApplied,
  onRemove,
  onClosed,
}: {
  title: string;
  onApplied: () => void;
  onRemove: () => void;
  onClosed: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button size="sm" variant="outline" aria-label={`Mark ${title} as applied`} onClick={onApplied}>
        Mark applied
      </Button>
      <Button size="sm" variant="ghost" aria-label={`Remove ${title} from the queue`} onClick={onRemove}>
        Remove
      </Button>
      <Button size="sm" variant="ghost" aria-label={`Mark ${title}'s posting closed`} title="The posting is gone" onClick={onClosed}>
        Closed
      </Button>
    </div>
  );
}

/**
 * Marks a job applied, and unmarks it. The label carries the state ("Mark applied" / "Applied"), like the job page's
 * toggle, so there's no checkbox role to announce it twice. On phones only the box shows.
 */
function AppliedButton({ applied, title, onToggle }: { applied: boolean; title: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={applied ? `Applied: ${title}. Activate to undo` : `Mark applied: ${title}`}
      title={applied ? "Applied (click to undo)" : "Mark as applied (x)"}
      onClick={onToggle}
      className={cn(
        "group/applied relative inline-flex shrink-0 items-center gap-1.5 rounded-md text-xs font-medium transition-colors outline-none motion-reduce:transition-none",
        "focus-visible:ring-2 focus-visible:ring-emerald-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        // The phone-sized box gets a 40px tap target from the invisible ::after; from sm the whole pill is the target.
        "after:absolute after:-inset-2.5 after:content-[''] sm:h-7 sm:rounded-full sm:border sm:pr-2.5 sm:pl-1.5 sm:after:-inset-x-1 sm:after:-inset-y-1.5",
        applied
          ? "text-emerald-700 sm:border-emerald-600/30 sm:bg-emerald-600/10 sm:hover:bg-emerald-600/15 dark:text-emerald-400 dark:sm:border-emerald-400/30 dark:sm:bg-emerald-400/10 dark:sm:hover:bg-emerald-400/15"
          : "text-muted-foreground hover:text-foreground sm:border-border sm:hover:border-emerald-500/60 sm:hover:bg-emerald-500/5",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded border transition-colors motion-reduce:transition-none sm:size-4",
          applied
            ? "border-emerald-500 bg-emerald-500 text-white"
            : "border-muted-foreground/70 text-transparent group-hover/applied:border-emerald-500 group-hover/applied:text-emerald-500/60",
        )}
      >
        <Check className="size-3.5 sm:size-3" strokeWidth={3} />
      </span>
      <span className="hidden min-w-[4.75rem] text-left whitespace-nowrap sm:inline">{applied ? "Applied" : "Mark applied"}</span>
    </button>
  );
}
