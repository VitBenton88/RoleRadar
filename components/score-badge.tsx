import { APPLY_TODAY_SCORE } from "@/lib/match";
import { cn } from "@/lib/utils";

/** The badge's width, shared with the job list's "Fit" column label so the two line up. */
export const SCORE_COL = "w-10";

export function ScoreBadge({
  score,
  label = true,
  className,
}: {
  score: number | null;
  /** Screen-reader text ("Fit score 92 out of 100"). Leave it out where a heading beside the badge already says it. */
  label?: boolean;
  className?: string;
}) {
  // Only "apply today" scores get color; amber and emerald otherwise mean queued and applied.
  const tone =
    score === null
      ? "border-border text-muted-foreground"
      : score >= APPLY_TODAY_SCORE
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
        : "border-border bg-muted/40 text-foreground/80";
  const shown = score ?? "—";
  return (
    <span
      title={score === null ? "Not scored yet" : `Fit score ${score}/100`}
      className={cn(
        "inline-flex h-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums",
        SCORE_COL,
        tone,
        className,
      )}
    >
      {label ? (
        <>
          <span className="sr-only">{score === null ? "Not scored yet" : `Fit score ${score} out of 100`}</span>
          <span aria-hidden="true">{shown}</span>
        </>
      ) : (
        shown
      )}
    </span>
  );
}
