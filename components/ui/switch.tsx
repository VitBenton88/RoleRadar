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
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="switch"
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "group inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-border bg-input p-0.5 transition-colors outline-none motion-reduce:transition-none dark:bg-input/80",
        "aria-checked:border-transparent aria-checked:bg-primary dark:aria-checked:bg-primary",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className="pointer-events-none block size-4 rounded-full bg-background shadow-sm transition-transform group-aria-checked:translate-x-4 motion-reduce:transition-none dark:bg-foreground dark:group-aria-checked:bg-primary-foreground"
      />
    </button>
  );
}

export { Switch };
