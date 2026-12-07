import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { PageWindow } from "@/lib/paging";

/**
 * Previous / Next under a long list (jobs, activity), with "21–40 of 57" between them. The ends stay as disabled buttons so the
 * row doesn't shift. Nothing when everything fits on one page.
 */
export function Pager({ label, window: w, href }: { label: string; window: PageWindow; href: (page: number) => string }) {
  if (w.pageCount <= 1) return null;
  const prev = (
    <>
      <ChevronLeft data-icon="inline-start" aria-hidden />
      Previous
    </>
  );
  const next = (
    <>
      Next
      <ChevronRight data-icon="inline-end" aria-hidden />
    </>
  );
  return (
    <nav aria-label={label} className="flex items-center justify-between gap-4">
      {w.page > 1 ? (
        <Link href={href(w.page - 1)} className={buttonVariants({ variant: "outline" })}>
          {prev}
        </Link>
      ) : (
        <Button variant="outline" disabled>
          {prev}
        </Button>
      )}
      <p aria-live="polite" className="font-mono text-xs text-muted-foreground">
        {w.from}–{w.to} of {w.total}
        <span className="sr-only">
          , page {w.page} of {w.pageCount}
        </span>
      </p>
      {w.page < w.pageCount ? (
        <Link href={href(w.page + 1)} className={buttonVariants({ variant: "outline" })}>
          {next}
        </Link>
      ) : (
        <Button variant="outline" disabled>
          {next}
        </Button>
      )}
    </nav>
  );
}
