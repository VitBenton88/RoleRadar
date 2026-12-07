/** Pure list updates behind the job list's optimistic status changes. */

type Row = { id: number; status: string; appliedAt: number | null };

/** The list after changing one job's status locally (before the server confirms). */
export function applyLocal<T extends Row>(
  jobs: T[],
  id: number,
  status: T["status"],
  { leaves, now }: { leaves: boolean; now: number },
): T[] {
  if (leaves) return jobs.filter((j) => j.id !== id);
  return jobs.map((j) =>
    j.id === id ? { ...j, status, appliedAt: status === "applied" ? (j.appliedAt ?? now) : null } : j,
  );
}

/** Undo one failed change: put that job back as it was, at its old position, leaving every other row alone. */
export function restoreJob<T extends Row>(jobs: T[], before: T, index: number): T[] {
  if (jobs.some((j) => j.id === before.id)) return jobs.map((j) => (j.id === before.id ? before : j));
  const at = Math.min(index, jobs.length);
  return [...jobs.slice(0, at), before, ...jobs.slice(at)];
}

/**
 * Fresh server data replaces the list, except that jobs you changed this visit stay where they were
 * (e.g. a job checked off in "New" stays visible, checked, even though the server no longer lists it there).
 */
export function mergeFromServer<T extends Row>(local: T[], server: T[], touched: ReadonlySet<number>): T[] {
  const out = [...server];
  const onServer = new Set(server.map((j) => j.id));
  local.forEach((j, i) => {
    if (touched.has(j.id) && !onServer.has(j.id)) out.splice(Math.min(i, out.length), 0, j);
  });
  return out;
}

/**
 * A job you changed this visit has had its moment (e.g. marked applied a few seconds ago): drop its row if the
 * server no longer lists it. Every other row stays as it is locally, since their saves may not be reflected in
 * `server` yet. (The caller also stops keeping it in its touched set.)
 */
export function settle<T extends Row>(local: T[], server: T[], id: number): T[] {
  return server.some((j) => j.id === id) ? local : local.filter((j) => j.id !== id);
}

/** Whether a status change takes the row out of the list it was made in. */
export function leavesList(status: string, queueActions: boolean): boolean {
  return status === "dismissed" || status === "closed" || (queueActions && status !== "queued");
}

/** The row the shortcuts act on, kept inside the list after it shrank (a refresh can drop rows under the focus). */
/**
 * Whether opening a job's posting changes its status: o (open) marks a new job read, a (apply) queues it.
 * Opening only moves a job forward: it never un-queues or un-applies one.
 */
export function opensForward(current: string, target: "seen" | "queued"): boolean {
  return target === "queued" ? current !== "applied" && current !== "queued" : current === "new";
}

export function clampFocus(focus: number, length: number): number {
  return Math.max(0, Math.min(focus, length - 1));
}
