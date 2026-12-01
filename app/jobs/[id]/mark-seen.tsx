"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";
import { patchStatus } from "@/lib/job-status-client";

/** Marks a job as seen once its detail page has been opened, so lists you go back to show it as read. */
export function MarkSeen({ id }: { id: number }) {
  const router = useRouter();
  useEffect(() => {
    // A failure isn't worth surfacing: it's marked seen next time.
    void patchStatus(id, "seen").then((ok) => ok && startTransition(() => router.refresh()));
  }, [id, router]);
  return null;
}
