import { cn } from "@/lib/utils";

export const NAV_LINKS: { href: string; label: string }[] = [
  { href: "/", label: "Dashboard" },
  { href: "/jobs", label: "Jobs" },
  { href: "/applied", label: "Applied" },
  { href: "/activity", label: "Activity" },
  { href: "/profile", label: "Profile" },
  { href: "/settings", label: "Settings" },
];

/** "/" matches only itself; other links match their own path and the pages under it. */
export const isActiveLink = (href: string, pathname: string) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

export const navLinkClass = (active: boolean) =>
  cn(
    "rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:text-foreground sm:px-2.5",
    active && "bg-muted text-foreground",
  );
