"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Keyboard } from "lucide-react";
import { FreshMatchChip } from "@/components/fresh-match-chip";
import { GovChip } from "@/components/gov-chip";
import { LocChip } from "@/components/loc-chip";
import { PriorityChip } from "@/components/priority-chip";
import { SCORE_COL, ScoreBadge } from "@/components/score-badge";
import { ACTION_MS, useIsMac, useUndo, useUndoFlash } from "@/components/undo-provider";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import type { JobListItem } from "@/lib/repo/jobs";
import { applyLocal, clampFocus, leavesList, mergeFromServer, restoreJob, settle } from "@/lib/job-list-state";
import { canMarkClosed, type PatchableStatus } from "@/lib/statuses";
import { formatDateTime, formatDay, timeAgo } from "@/lib/format";
import { isGovJob } from "@/lib/gov";
import { markSeen, patchStatus } from "@/lib/job-status-client";
import { isTyping, shortcutGroups } from "@/lib/keyboard";
import { isFreshMatch, isPriorityJob } from "@/lib/match";
import { undoLabel } from "@/lib/undo";
import { cn } from "@/lib/utils";

/** The title link of a row: where keyboard focus goes when j/k moves, so screen readers announce the job. */
const rowLink = (row: HTMLLIElement | null | undefined) => row?.querySelector<HTMLAnchorElement>("a[data-row-link]");

/** A job marked applied stays, showing Applied, as long as its undo toast shows, then leaves lists that don't show applied jobs. */
const SETTLE_MS = ACTION_MS;
/** While the pointer or keyboard focus is on that row, wait this long and look again. */
const SETTLE_RETRY_MS = 1000;
const FADE_MS = 200;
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
  const [server, setServer] = useState(initial);
  const [focusState, setFocus] = useState(0);
  /** The row the shortcuts act on; a refresh can shrink the list under it. */
  const focus = clampFocus(focusState, jobs.length);
  const [error, setError] = useState<string | null>(null);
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
  /** Pending removals of rows just marked applied, and the rows fading out right now. */
  const settleTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const [leaving, setLeaving] = useState<ReadonlySet<number>>(new Set());
  /** The latest server list, for timers that fire after it changed. */
  const latestServer = useRef(initial);
  const ringTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    alive.current = true;
    const timers = settleTimers.current;
    return () => {
      alive.current = false;
      clearTimeout(ringTimer.current);
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    latestServer.current = server;
  }, [server]);

  const stopLeaving = (id: number) =>
    setLeaving((s) => {
      if (!s.has(id)) return s;
      const next = new Set(s);
      next.delete(id);
      return next;
    });

  /** Stop a pending removal, including one already fading (an undo or key press then must leave the row visible). */
  function cancelSettle(id: number) {
    clearTimeout(settleTimers.current.get(id));
    settleTimers.current.delete(id);
    stopLeaving(id);
  }

  /** After `ms`, fade the row out and drop it if the server no longer lists it. Never while you're on that row. */
  function scheduleSettle(id: number, ms: number) {
    cancelSettle(id);
    settleTimers.current.set(
      id,
      setTimeout(() => {
        settleTimers.current.delete(id);
        if (!alive.current) return;
        const live = rows.current.filter((r): r is HTMLLIElement => r !== null && r.isConnected);
        const at = live.findIndex((r) => r.dataset.jobId === String(id));
        const row = live[at];
        // Touch screens leave :hover on the last thing tapped, so only a real pointer's hover counts.
        const hovered = window.matchMedia("(hover: hover)").matches && row?.matches(":hover");
        if (row && (hovered || row.querySelector(":focus-visible"))) {
          scheduleSettle(id, SETTLE_RETRY_MS);
          return;
        }
        if (row && latestServer.current.some((j) => j.id === id)) {
          // It belongs in this list (e.g. the Applied tab): nothing to remove.
          touched.current.delete(id);
          return;
        }
        setLeaving((s) => new Set(s).add(id));
        settleTimers.current.set(
          id,
          setTimeout(() => {
            settleTimers.current.delete(id);
            if (!alive.current) return;
            stopLeaving(id);
            touched.current.delete(id);
            const server = latestServer.current;
            setJobs((js) => settle(js, server, id));
            // Keep the shortcut focus on the same job (or the last one) once the row above it is gone.
            if (at >= 0) setFocus((f) => (f > at ? f - 1 : Math.max(0, Math.min(f, live.length - 2))));
          }, FADE_MS),
        );
      }, ms),
    );
  }

  // Fresh server data (after router.refresh or navigation) replaces the list, keeping rows you acted on.
  if (initial !== server) {
    setServer(initial);
    setJobs((local) => mergeFromServer(local, initial, touched.current));
  }

  /**
   * Apply a status change optimistically; undo just this job if the server didn't save it.
   * `implicit`: opening a new job, which marks it read only if the server still has it as new.
   */
  async function change(job: JobListItem, status: PatchableStatus, { implicit = false } = {}) {
    if (saving.has(job.id)) return;
    saving.add(job.id);
    cancelSettle(job.id);
    const leaves = leavesList(status, queueActions);
    const index = jobs.findIndex((j) => j.id === job.id);
    setError(null);
    touched.current.add(job.id);
    setJobs((js) => applyLocal(js, job.id, status, { leaves, now: Date.now() }));
    if (leaves) setFocus((f) => Math.max(0, Math.min(f, jobs.length - 2)));
    const ok = implicit ? await markSeen(job.id) : await patchStatus(job.id, status);
    saving.delete(job.id);
    if (!ok) {
      setJobs((js) => restoreJob(js, job, index));
      setError(`Couldn't save "${job.title}" as ${status}. Try again.`);
      return;
    }
    const label = undoLabel(job.status, status, job.title);
    if (label && job.status !== "closed") {
      undo.push({
        jobId: job.id,
        title: job.title,
        prev: { status: job.status, appliedAt: job.appliedAt },
        next: status,
        label,
        restoreLocal: () => {
          if (!alive.current) return;
          cancelSettle(job.id);
          touched.current.add(job.id);
          setError(null);
          setJobs((js) => restoreJob(js, job, index));
        },
      });
    }
    if (status === "applied" && !leaves) scheduleSettle(job.id, SETTLE_MS);
    // Other lists and counts on the page (and pages you go back to) pick up the change.
    startTransition(() => router.refresh());
  }

  function open(job: JobListItem, status: "seen" | "queued") {
    window.open(job.applyUrl, "_blank", "noopener,noreferrer");
    // Opening only moves a job forward: never un-queue or un-apply it.
    const movesForward = status === "queued" ? job.status !== "applied" && job.status !== "queued" : job.status === "new";
    if (movesForward) void change(job, status, { implicit: status === "seen" });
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

  // After an undo, the first list showing the restored job highlights its row and puts focus there.
  useEffect(() => {
    if (!flash) return;
    const i = jobs.findIndex((j) => j.id === flash.jobId);
    if (i < 0) return;
    // Claimed inside the frame: if this effect re-runs first, the cancelled frame hasn't used up the claim.
    const frame = requestAnimationFrame(() => {
      if (!undo.claimFlash(flash.token)) return;
      if (keyboard) setFocus(i);
      setRingId(flash.jobId);
      const row = rows.current[i];
      rowLink(row)?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest" });
      clearTimeout(ringTimer.current);
      ringTimer.current = setTimeout(() => setRingId((id) => (id === flash.jobId ? null : id)), RING_MS);
    });
    return () => cancelAnimationFrame(frame);
  }, [undo, flash, jobs, keyboard]);

  useEffect(() => {
    if (!keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      // Holding a key would otherwise dismiss job after job, or open tab after tab.
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const job = jobs[focus];
      const move = (to: number) => {
        e.preventDefault();
        const next = Math.max(0, Math.min(jobs.length - 1, to));
        setFocus(next);
        const row = rows.current[next];
        rowLink(row)?.focus({ preventScroll: true });
        row?.scrollIntoView({ block: "nearest" });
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
              leaving.has(job.id) && "pointer-events-none opacity-0",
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
            <a
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => job.status === "new" && void change(job, "seen", { implicit: true })}
              aria-label={`Open ${job.title} at ${job.company}`}
              className="hidden rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
            >
              <ExternalLink className="size-4" />
            </a>
          </li>
        );
      })}
    </ul>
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

export function ShortcutHint() {
  const groups = shortcutGroups(useIsMac());
  return (
    <div className="hidden shrink-0 items-center gap-2.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground/80 shadow-xs sm:flex">
      <Keyboard aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <ul aria-label="Keyboard shortcuts" className="flex items-center gap-2.5">
        {groups.map((g) => (
          <li key={g.label} className="flex items-center gap-3 border-l border-border pl-2.5 first-of-type:border-l-0 first-of-type:pl-0">
            {g.keys.map(([k, action]) => (
              <span key={k} className="flex items-center gap-1.5 whitespace-nowrap">
                <Kbd>{k}</Kbd>
                {action}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
