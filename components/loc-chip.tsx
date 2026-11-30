import type { LocClass } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

const LABEL: Record<LocClass, string> = {
  remote_us: "Remote US",
  south_florida: "South FL",
  unknown: "Location?",
  reject: "Ineligible",
};

const TONE: Record<LocClass, string> = {
  remote_us: "text-sky-700 dark:text-sky-400 bg-sky-500/10",
  south_florida: "text-violet-700 dark:text-violet-400 bg-violet-500/10",
  unknown: "text-muted-foreground bg-muted",
  reject: "text-destructive bg-destructive/10",
};

export function LocChip({ locClass, title }: { locClass: LocClass; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium", TONE[locClass])}>
      {LABEL[locClass]}
    </span>
  );
}
