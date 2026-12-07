"use client";

import { Keyboard } from "lucide-react";
import { useIsMac } from "@/components/undo-provider";
import { Kbd } from "@/components/ui/kbd";
import { shortcutGroups } from "@/lib/keyboard";

/** The keyboard shortcuts for the job list beside it (desktop only). */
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
