import type * as React from "react";
import { cn } from "@/lib/utils";

/** A keycap. data-slot="kbd" lets containers like Tooltip restyle it. */
function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-b-2 border-border bg-muted px-1 font-mono text-[11px] leading-none font-medium text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export { Kbd };
