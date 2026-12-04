"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActiveLink, NAV_LINKS, navLinkClass } from "@/lib/nav";

export function NavLinks() {
  const pathname = usePathname();
  return (
    <>
      {NAV_LINKS.map((l) => {
        const active = isActiveLink(l.href, pathname);
        return (
          <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined} className={navLinkClass(active)}>
            {l.label}
          </Link>
        );
      })}
    </>
  );
}
