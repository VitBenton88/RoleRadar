import { Star } from "lucide-react";
import { APPLY_TODAY_SCORE } from "@/lib/match";

/** Replaces the South FL and Fresh match chips on priority jobs (see isPriorityJob). Solid, so it outranks the tinted chips. */
export function PriorityChip({ locationText }: { locationText?: string }) {
  return (
    <span
      title={locationText}
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-violet-700 px-1.5 py-0.5 text-[11px] font-semibold text-white dark:bg-violet-400 dark:text-violet-950"
    >
      <Star aria-hidden className="size-3 fill-current" />
      Priority · South FL
      <span className="sr-only">: scored {APPLY_TODAY_SCORE}+, posted in the last 24 hours, in South Florida</span>
    </span>
  );
}
