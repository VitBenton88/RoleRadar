import Link from "next/link";
import { Suspense } from "react";
import { Radar } from "lucide-react";
import { MobileMenu, MobileMenuButton } from "@/components/mobile-menu";
import { NavLinks } from "@/components/nav-links";
import { NAV_LINKS, navLinkClass } from "@/lib/nav";
import { ThemeToggle } from "@/components/theme-toggle";

function StaticLinks() {
  return (
    <>
      {NAV_LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={navLinkClass(false)}>
          {l.label}
        </Link>
      ))}
    </>
  );
}

export function Nav() {
  return (
    <header className="sticky top-0 z-20 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Link href="/" aria-label="RoleRadar home" className="flex items-center gap-2 font-mono text-sm font-semibold tracking-tight">
          <Radar className="size-4 text-emerald-500" aria-hidden />
          <span>roleradar</span>
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-0.5 text-sm sm:flex sm:gap-1">
          <Suspense fallback={<StaticLinks />}>
            <NavLinks />
          </Suspense>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <Suspense fallback={<MobileMenuButton />}>
            <MobileMenu />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
