import { Landmark } from "lucide-react";

/** Marks a government job (see isGovJob). */
export function GovChip() {
  return (
    <span
      title="Government job"
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-slate-500/10 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300"
    >
      <Landmark aria-hidden className="size-3" />
      Gov
      <span className="sr-only">: government job</span>
    </span>
  );
}
