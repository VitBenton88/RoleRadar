"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";

/** Marks a job as seen once its detail page has been opened, so lists you go back to show it as read. */
export function MarkSeen({ id }: { id: number }) {
  const router = useRouter();
  useEffect(() => {
    fetch(`/api/jobs/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "seen" }),
    })
      .then((res) => res.ok && startTransition(() => router.refresh()))
      .catch(() => {}); // not worth surfacing: it's marked seen next time
  }, [id, router]);
  return null;
}
