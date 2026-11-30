"use client";

import { useEffect } from "react";

/** Marks a job as seen once its detail page has been opened. */
export function MarkSeen({ id }: { id: number }) {
  useEffect(() => {
    void fetch(`/api/jobs/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "seen" }),
    });
  }, [id]);
  return null;
}
