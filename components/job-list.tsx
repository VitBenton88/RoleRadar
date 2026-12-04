"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Keyboard } from "lucide-react";
import { FreshMatchChip } from "@/components/fresh-match-chip";
import { GovChip } from "@/components/gov-chip";
import { LocChip } from "@/components/loc-chip";
import { PriorityChip } from "@/components/priority-chip";
import { ScoreBadge } from "@/components/score-badge";
import { useIsMac, useUndo } from "@/components/undo-provider";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import type { JobListItem } from "@/lib/repo/jobs";
import { applyLocal, leavesList, mergeFromServer, restoreJob, settle } from "@/lib/job-list-state";
import { canMarkClosed, type PatchableStatus } from "@/lib/statuses";
import { formatDateTime, formatDay, timeAgo } from "@/lib/format";
import { isGovJob } from "@/lib/gov";
import { patchStatus } from "@/lib/job-status-client";
import { isTyping, shortcutGroups } from "@/lib/keyboard";
import { isFreshMatch, isPriorityJob } from "@/lib/match";
import { undoLabel } from "@/lib/undo";
import { cn } from "@/lib/utils";

/** The title link of a row: where keyboard focus goes when j/k moves, so screen readers announce the job. */
const rowLink = (row: HTMLLIElement | null | undefined) => row?.querySelector<HTMLAnchorElement>("a[data-row-link]");

/** A job checked off as applied stays, checked, about as long as its undo toast shows, then leaves lists that don't show applied jobs. */
const SETTLE_MS = 6000;
/** While the pointer or keyboard focus is on that row, wait this long and look again. */
const SETTLE_RETRY_MS = 1000;
const FADE_MS = 200;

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
  const [focus, setFocus] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  /** Jobs changed during this visit: they stay in the list even if fresh server data no longer includes them. */
  const touched = useRef(new Set<number>());
  /** One save per job at a time (shared with every list on the page), so quick double toggles can't land out of order. */
  const undo = useUndo();
  const saving = undo.saving;
  /** Undo can fire after this list is gone (e.g. its section emptied); then it must not touch state. */
  const alive = useRef(false);
  /** The row undo just restored, ringed for a moment. */
  const [ringId, setRingId] = useState<number | null>(null);
  /** Pending removals of checked-off rows, and the rows fading out right now. */
  const settleTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const [leaving, setLeaving] = useState<ReadonlySet<number>>(new Set());
  /** The latest server list, for timers that fire after it changed. */
  const latestServer = useRef(initial);

  useEffect(() => {
    alive.current = true;
    const timers = settleTimers.current;
    return () => {
      alive.current = false;
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    latestServer.current = server;
  }, [server]);

  function cancelSettle(id: number) {
    clearTimeout(settleTimers.current.get(id));
    settleTimers.current.delete(id);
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
        if (row && (row.matches(":hover") || row.querySelector(":focus-visible"))) {
          scheduleSettle(id, SETTLE_RETRY_MS);
          return;
        }
        if (row && latestServer.current.some((j) => j.id === id)) {
          // It belongs in this list (e.g. the Applied page): nothing to remove.
          touched.current.delete(id);
          return;
        }
        setLeaving((s) => new Set(s).add(id));
        settleTimers.current.set(
          id,
          setTimeout(() => {
            settleTimers.current.delete(id);
            if (!alive.current) return;
            setLeaving((s) => {
              const next = new Set(s);
              next.delete(id);
              return next;
            });
            setJobs((js) => settle(js, latestServer.current, touched.current, id));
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

  /** Apply a status change optimistically; undo just this job if the server didn't save it. */
  async function change(job: JobListItem, status: PatchableStatus) {
    if (saving.has(job.id)) return;
    saving.add(job.id);
    cancelSettle(job.id);
    const leaves = leavesList(status, queueActions);
    const index = jobs.findIndex((j) => j.id === job.id);
    setError(null);
    touched.current.add(job.id);
    setJobs((js) => applyLocal(js, job.id, status, { leaves, now: Date.now() }));
    if (leaves) setFocus((f) => Math.max(0, Math.min(f, jobs.length - 2)));
    const ok = await patchStatus(job.id, status);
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
    if (status === "queued" ? job.status !== "applied" && job.status !== "queued" : job.status === "new") void change(job, status);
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
    const flash = undo.flash;
    if (!flash) return;
    const i = jobs.findIndex((j) => j.id === flash.jobId);
    if (i < 0 || !undo.claimFlash(flash.token)) return;
    const frame = requestAnimationFrame(() => {
      if (keyboard) setFocus(i);
      setRingId(flash.jobId);
      const row = rows.current[i];
      rowLink(row)?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest" });
      setTimeout(() => setRingId((id) => (id === flash.jobId ? null : id)), 1200);
    });
    return () => cancelAnimationFrame(frame);
  }, [undo, jobs, keyboard]);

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
            // Tabbing into a row (its checkbox, link or buttons) makes it the row the shortcuts act on.
            onFocus={() => keyboard && focus !== i && setFocus(i)}
            className={cn(
              "group flex items-center gap-3 py-3 transition-[color,background-color,box-shadow,opacity] duration-200 motion-reduce:transition-none sm:gap-4",
              leaving.has(job.id) && "pointer-events-none opacity-0",
              ringId === job.id && "ring-2 ring-emerald-500/50 ring-inset",
              // Priority rows: a real 4px violet border (the emerald focus stripe is an inset shadow, so both show),
              // with 4px less left padding so the content doesn't shift.
              priority ? "border-l-4 border-l-violet-500 pl-2 pr-3 sm:pl-3 sm:pr-4" : "px-3 sm:px-4",
              focused && "shadow-[inset_2px_0_0_var(--color-emerald-500)]",
              priority
                ? focused
                  ? "bg-violet-500/15 dark:bg-violet-400/20"
                  : "bg-violet-500/[0.07] hover:bg-violet-500/[0.12] dark:bg-violet-400/10 dark:hover:bg-violet-400/[0.16]"
                : focused
                  ? "bg-muted/60"
                  : "hover:bg-muted/30",
            )}
          >
            {!queueActions && (
              <AppliedCheckbox checked={job.status === "applied"} label={job.title} onToggle={() => toggleApplied(job)} />
            )}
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
                <span className="hidden font-mono text-[11px] sm:inline">{job.sources.join(" · ")}</span>
                {job.status === "queued" && <span className="text-amber-600 dark:text-amber-400">queued</span>}
                {job.status === "applied" && (
                  <span className="text-emerald-600 dark:text-emerald-400">Applied {formatDay(job.appliedAt)}</span>
                )}
              </div>
            </div>
            {queueActions && (
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Mark ${job.title} as applied`}
                  onClick={() => void change(job, "applied")}
                >
                  Mark applied
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${job.title} from the queue`}
                  onClick={() => void change(job, "seen")}
                >
                  Remove
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Mark ${job.title}'s posting closed`}
                  title="The posting is gone"
                  onClick={() => markClosed(job)}
                >
                  Closed
                </Button>
              </div>
            )}
            <a
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => job.status === "new" && void change(job, "seen")}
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

export function AppliedCheckbox({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={checked ? `Applied to ${label}. Uncheck to undo` : `Mark ${label} as applied`}
      title={checked ? "Applied (click to undo)" : "Mark as applied (x)"}
      onClick={onToggle}
      className={cn(
        // The box is 20px; the invisible ::after makes the tap target 40px.
        "relative flex size-5 shrink-0 items-center justify-center rounded border transition-colors after:absolute after:-inset-2.5 after:content-['']",
        checked
          ? "border-emerald-500 bg-emerald-500 text-white"
          : "border-muted-foreground/50 text-transparent hover:border-emerald-500 hover:text-emerald-500/60",
      )}
    >
      <Check className="size-3.5" strokeWidth={3} />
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
