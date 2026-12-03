import { APPLY_TODAY_SCORE } from "@/lib/match";
import { cn } from "@/lib/utils";

export function ScoreBadge({ score, className }: { score: number | null; className?: string }) {
  // Only "apply today" scores get color; amber and emerald otherwise mean queued and applied.
  const tone =
    score === null
      ? "border-border text-muted-foreground"
      : score >= APPLY_TODAY_SCORE
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
        : "border-border bg-muted/40 text-foreground/80";
  return (
    <span
      title={score === null ? "Not scored yet" : `Fit score ${score}/100`}
      className={cn(
        "inline-flex h-7 w-10 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums",
        tone,
        className,
      )}
    >
      {score ?? "—"}
    </span>
  );
}
