import Link from "next/link";
import { jobViewHref } from "@/lib/job-views";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md space-y-3 py-16 text-center">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p className="text-sm text-muted-foreground">That job or page doesn&apos;t exist. It may have been removed.</p>
      <p className="text-sm">
        <Link href="/" className="underline underline-offset-4">
          Back to the dashboard
        </Link>{" "}
        ·{" "}
        <Link href={jobViewHref("all")} className="underline underline-offset-4">
          All jobs
        </Link>
      </p>
    </div>
  );
}
