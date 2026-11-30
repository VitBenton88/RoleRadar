import { cn } from "@/lib/utils";

export const NAV_LINKS: { href: string; label: string; desktopOnly?: boolean }[] = [
  { href: "/", label: "Dashboard" },
  { href: "/jobs", label: "Jobs" },
  { href: "/applied", label: "Applied" },
  // Hidden on phones to fit the bar; the dashboard's status line links to it.
  { href: "/activity", label: "Activity", desktopOnly: true },
  { href: "/settings", label: "Settings" },
];

export const navLinkClass = (active: boolean, desktopOnly = false) =>
  cn(
    "rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:text-foreground sm:px-2.5",
    active && "bg-muted text-foreground",
    desktopOnly && "hidden sm:inline-block",
  );
