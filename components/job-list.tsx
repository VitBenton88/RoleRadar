"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { LocChip } from "@/components/loc-chip";
import { ScoreBadge } from "@/components/score-badge";
import { Button } from "@/components/ui/button";
import type { JobListItem } from "@/lib/repo/jobs";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

type Status = "seen" | "dismissed" | "queued" | "applied";

async function patchStatus(id: number, status: Status): Promise<boolean> {
  try {
    const res = await fetch(`/api/jobs/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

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
  const [jobs, setJobs] = useState(initial);
  const [focus, setFocus] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rows = useRef<(HTMLLIElement | null)[]>([]);

  /** Apply a status change optimistically; undo it if the server didn't save it. */
  async function change(job: JobListItem, status: Status) {
    const leaves = status === "dismissed" || (queueActions && status !== "queued");
    const before = jobs;
    setError(null);
    setJobs((js) =>
      leaves ? js.filter((j) => j.id !== job.id) : js.map((j) => (j.id === job.id ? { ...j, status } : j)),
    );
    if (leaves) setFocus((f) => Math.max(0, Math.min(f, jobs.length - 2)));
    if (!(await patchStatus(job.id, status))) {
      setJobs(before);
      setError(`Couldn't save "${job.title}" as ${status}. Try again.`);
    }
  }

  function open(job: JobListItem, status: "seen" | "queued") {
    window.open(job.applyUrl, "_blank", "noopener,noreferrer");
    void change(job, status);
  }

  function dismiss(job: JobListItem) {
    void change(job, "dismissed");
  }

  useEffect(() => {
    if (!keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const job = jobs[focus];
      const move = (to: number) => {
        e.preventDefault();
        const next = Math.max(0, Math.min(jobs.length - 1, to));
        setFocus(next);
        rows.current[next]?.scrollIntoView({ block: "nearest" });
      };
      if (e.key === "j") move(focus + 1);
      else if (e.key === "k") move(focus - 1);
      else if (job && e.key === "o") open(job, "seen");
      else if (job && e.key === "a") open(job, "queued");
      else if (job && e.key === "d") dismiss(job);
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
      {jobs.map((job, i) => (
        <li
          key={job.id}
          ref={(el) => {
            rows.current[i] = el;
          }}
          data-job-id={job.id}
          aria-current={keyboard && i === focus ? "true" : undefined}
          onMouseEnter={() => keyboard && setFocus(i)}
          className={cn(
            "group flex items-center gap-3 px-3 py-3 transition-colors sm:gap-4 sm:px-4",
            keyboard && i === focus ? "bg-muted/60" : "hover:bg-muted/30",
          )}
        >
          <ScoreBadge score={job.score} />
          <div className="min-w-0 flex-1">
            <Link
              href={`/jobs/${job.id}`}
              className={cn(
                "block truncate text-sm font-medium hover:underline underline-offset-4",
                job.status !== "new" && "text-muted-foreground",
              )}
            >
              {job.title}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground/80">{job.company}</span>
              <LocChip locClass={job.locClass} title={job.locationText} />
              <span title={job.postedAt ? `Posted ${new Date(job.postedAt).toLocaleString()}` : undefined}>
                {timeAgo(job.postedAt ?? job.firstSeenAt, now)}
              </span>
              <span className="hidden font-mono text-[11px] sm:inline">{job.sources.join(" · ")}</span>
              {job.status === "queued" && <span className="text-amber-600 dark:text-amber-400">queued</span>}
            </div>
          </div>
          {queueActions && (
            <div className="flex shrink-0 items-center gap-1">
              <Button size="sm" variant="outline" onClick={() => void change(job, "applied")}>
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
            </div>
          )}
          <a
            href={job.applyUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => void change(job, "seen")}
            aria-label={`Open ${job.title} at ${job.company}`}
            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ExternalLink className="size-4" />
          </a>
        </li>
      ))}
    </ul>
    </>
  );
}

export function ShortcutHint() {
  const keys: [string, string][] = [
    ["j/k", "move"],
    ["o", "open"],
    ["a", "queue"],
    ["d", "dismiss"],
  ];
  return (
    <p className="hidden items-center gap-3 text-xs text-muted-foreground sm:flex">
      {keys.map(([k, label]) => (
        <span key={k} className="flex items-center gap-1">
          <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">{k}</kbd>
          {label}
        </span>
      ))}
    </p>
  );
}
