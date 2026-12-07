import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, cache } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { FreshMatchChip } from "@/components/fresh-match-chip";
import { GovChip } from "@/components/gov-chip";
import { LocChip } from "@/components/loc-chip";
import { PriorityChip } from "@/components/priority-chip";
import { ScoreBadge } from "@/components/score-badge";
import { buttonVariants } from "@/components/ui/button";
import { appDb, requestNow } from "@/lib/db/app";
import { timeAgo } from "@/lib/format";
import { isGovJob } from "@/lib/gov";
import { isFreshMatch, isPriorityJob } from "@/lib/match";
import { tidyDescription } from "@/lib/pipeline/normalize";
import { getJob, parseJobId, type JobWithScore } from "@/lib/repo/jobs";
import { cn } from "@/lib/utils";
import { AppliedToggle } from "./applied-toggle";
import { ClosedToggle } from "./closed-toggle";
import { MarkSeen } from "./mark-seen";

/** The job for a URL id, read once per request: the page and its metadata share this result. */
const loadJob = cache(async (rawId: string) => {
  const id = parseJobId(rawId);
  return id === null ? null : getJob(await appDb(), id);
});

/** Title, company, chips and the actions you can take on the job. Violet when it's a priority job. */
function JobHeader({ job, now, priority }: { job: JobWithScore; now: number; priority: boolean }) {
  return (
    <header
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
        priority &&
          "rounded-lg border border-violet-500/30 border-l-4 border-l-violet-500 bg-violet-500/[0.07] p-4 dark:bg-violet-400/10",
      )}
    >
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{job.title}</h1>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{job.company}</span>
          {isGovJob(job) && <GovChip />}
          {priority ? (
            <PriorityChip locationText={job.locationText} />
          ) : (
            <>
              <LocChip locClass={job.locClass} />
              {isFreshMatch(job, now) && <FreshMatchChip />}
            </>
          )}
          <span className="before:mr-2 before:content-['·']">{job.locationText || "Location not stated"}</span>
          <span className="before:mr-2 before:content-['·']">{timeAgo(job.postedAt ?? job.firstSeenAt, now)}</span>
          <span className="font-mono text-xs before:mr-2 before:content-['·']">{job.sources.join(", ")}</span>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {job.status !== "closed" && (
          <AppliedToggle id={job.id} title={job.title} status={job.status} appliedAt={job.appliedAt} />
        )}
        {/* Applied jobs keep their record; a job the worker closed is the worker's to reopen. */}
        {job.status !== "applied" && (job.status !== "closed" || job.closedByUser) && (
          <ClosedToggle id={job.id} title={job.title} status={job.status} />
        )}
        <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants(), "shrink-0")}>
          Open posting <ExternalLink />
        </a>
      </div>
    </header>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {items.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ul>
  );
}

/** The fit score with the model's reasons and red flags, or a note that it isn't scored yet. */
function FitCard({ job }: { job: JobWithScore }) {
  if (job.score === null) {
    return <p className="text-sm text-muted-foreground">Not scored yet. The worker scores new jobs after each check.</p>;
  }
  return (
    <section aria-labelledby="fit-heading" className="rounded-lg border border-border/60 bg-card p-5 shadow-xs">
      <div className="flex items-center gap-3">
        <ScoreBadge score={job.score} label={false} />
        <div>
          <h2 id="fit-heading" className="font-medium">
            Fit score
          </h2>
          <p className="text-xs text-muted-foreground">How well this job matches your resume, 0–100.</p>
        </div>
        {job.salary && <span className="ml-auto font-mono text-sm text-muted-foreground">{job.salary}</span>}
      </div>
      {job.reasons && job.reasons.length > 0 && (
        <div className="mt-4">
          <BulletList items={job.reasons} />
        </div>
      )}
      {job.redFlags && job.redFlags.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-destructive">Red flags</h3>
          <BulletList items={job.redFlags} />
        </div>
      )}
    </section>
  );
}

function Description({ text }: { text: string }) {
  return (
    <section aria-labelledby="desc-heading" className="space-y-2">
      <h2 id="desc-heading" className="text-sm font-medium text-muted-foreground">
        Description
      </h2>
      <p className="max-w-prose text-[15px] leading-relaxed whitespace-pre-line text-foreground/90">
        {tidyDescription(text) || "No description in the feed. Open the posting to read it."}
      </p>
    </section>
  );
}

async function JobDetail({ params }: { params: Promise<{ id: string }> }) {
  const job = await loadJob((await params).id);
  if (!job) notFound();
  const now = await requestNow();

  return (
    <article className="space-y-8">
      {job.status === "new" && <MarkSeen id={job.id} />}
      <JobHeader job={job} now={now} priority={isPriorityJob(job, now)} />
      {job.status === "closed" && !job.closedByUser && (
        <p className="text-sm text-muted-foreground">This posting left the company&apos;s board.</p>
      )}
      <FitCard job={job} />
      <Description text={job.description} />
    </article>
  );
}

/** The tab shows which job this is; an unknown id falls back to the layout's default title. */
export async function generateMetadata({ params }: PageProps<"/jobs/[id]">): Promise<Metadata> {
  const job = await loadJob((await params).id);
  return job ? { title: `${job.title} at ${job.company}` } : {};
}

export default function JobPage({ params }: PageProps<"/jobs/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/jobs" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All jobs
      </Link>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading job…</p>}>
        <JobDetail params={params} />
      </Suspense>
    </div>
  );
}
