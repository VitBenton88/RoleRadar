"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isActiveLink, NAV_LINKS, navLinkClass } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** The closed menu button, shown while the pathname is still loading. */
export function MobileMenuButton() {
  return (
    <Button variant="ghost" size="icon-lg" aria-label="Menu" aria-expanded={false} aria-disabled className="sm:hidden">
      <Menu />
    </Button>
  );
}

/** Phone-only nav: a button that opens the main links in a panel under the header. */
export function MobileMenu() {
  const pathname = usePathname();
  // The menu is open for the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpenOn(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      button.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const wide = window.matchMedia("(min-width: 40rem)");
    const onWide = () => wide.matches && close();
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    wide.addEventListener("change", onWide);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="sm:hidden"
      // Tabbing past the last link (or anywhere outside) closes the menu, like a click outside does.
      onBlur={(e) => {
        // relatedTarget is null when focus goes nowhere (e.g. a click on the panel's padding): keep it open then.
        const next = e.relatedTarget as Node | null;
        if (open && next && !root.current?.contains(next)) setOpenOn(null);
      }}
    >
      <Button
        ref={button}
        variant="ghost"
        size="icon-lg"
        aria-label="Menu"
        aria-expanded={open}
        aria-controls={open ? "mobile-nav" : undefined}
        onClick={() => setOpenOn(open ? null : pathname)}
      >
        {open ? <X /> : <Menu />}
      </Button>
      {open && (
        <nav
          id="mobile-nav"
          aria-label="Main"
          className="absolute inset-x-0 top-full flex flex-col gap-0.5 border-b border-border/60 bg-background px-4 py-2 text-sm shadow-sm"
        >
          {NAV_LINKS.map((l) => {
            const active = isActiveLink(l.href, pathname);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpenOn(null)}
                className={cn(navLinkClass(active), "flex min-h-11 items-center px-3")}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
