import { Zap } from "lucide-react";
import { APPLY_TODAY_SCORE } from "@/lib/match";

const EXPLAIN = `scored ${APPLY_TODAY_SCORE}+, posted in the last 24 hours`;

/** Marks an apply-today match that was just posted (see isFreshMatch). */
export function FreshMatchChip() {
  return (
    <span
      title={`Fresh match: ${EXPLAIN}`}
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-fuchsia-500/10 px-1.5 py-0.5 text-[11px] font-medium text-fuchsia-700 dark:text-fuchsia-400"
    >
      <Zap aria-hidden className="size-3" />
      Fresh match
      <span className="sr-only">: {EXPLAIN}</span>
    </span>
  );
}
