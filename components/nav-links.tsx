"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_LINKS, navLinkClass } from "@/lib/nav";

export function NavLinks() {
  const pathname = usePathname();
  return (
    <>
      {NAV_LINKS.map((l) => {
        const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
        return (
          <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined} className={navLinkClass(active, l.desktopOnly)}>
            {l.label}
          </Link>
        );
      })}
    </>
  );
}
