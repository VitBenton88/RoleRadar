import { cn } from "@/lib/utils";

export function ScoreBadge({ score, className }: { score: number | null; className?: string }) {
  const tone =
    score === null
      ? "border-border text-muted-foreground"
      : score >= 85
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        : score >= 70
          ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
          : "border-border bg-muted/40 text-muted-foreground";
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
