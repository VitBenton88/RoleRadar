import { cn } from "@/lib/utils";

export const NAV_LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/jobs", label: "Jobs" },
  { href: "/activity", label: "Activity" },
  { href: "/settings", label: "Settings" },
] as const;

export const navLinkClass = (active: boolean) =>
  cn(
    "rounded-md px-2.5 py-1.5 text-muted-foreground transition-colors hover:text-foreground",
    active && "bg-muted text-foreground",
  );
