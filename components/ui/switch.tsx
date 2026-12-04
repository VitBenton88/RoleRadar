"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";

type SwitchProps = Omit<React.ComponentProps<"button">, "onChange" | "role" | "type"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
};

/** An on/off switch: a button with role="switch", toggled by click, Space or Enter. */
function Switch({ checked, onCheckedChange, className, ...props }: SwitchProps) {
  return (
    <button
      {...props}
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="switch"
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        // Off: a visible track and a grey thumb (WCAG 1.4.11 wants 3:1 for the state). On: primary with a light thumb.
        "group inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-muted-foreground/50 bg-muted p-0.5 transition-colors outline-none motion-reduce:transition-none dark:border-border dark:bg-input/80",
        "aria-checked:border-transparent aria-checked:bg-primary dark:aria-checked:bg-primary",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-progress",
        className,
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none block size-4 rounded-full bg-muted-foreground shadow-sm transition-transform group-aria-checked:translate-x-4 group-aria-checked:bg-background motion-reduce:transition-none dark:bg-foreground dark:group-aria-checked:bg-primary-foreground"
      />
    </button>
  );
}

export { Switch };
