import { describe, expect, it } from "vitest";
import { applyLocal, leavesList, mergeFromServer, restoreJob, settle } from "@/lib/job-list-state";
import { canMarkClosed } from "@/lib/statuses";

type J = { id: number; status: string; appliedAt: number | null; title: string };
const job = (id: number, status = "new", title = `Job ${id}`): J => ({ id, status, appliedAt: null, title });
const ids = (js: J[]) => js.map((j) => j.id);

describe("applyLocal", () => {
  it("updates the job in place, stamping the applied date", () => {
    const out = applyLocal([job(1), job(2)], 2, "applied", { leaves: false, now: 50 });
    expect(out[1]).toMatchObject({ id: 2, status: "applied", appliedAt: 50 });
    expect(out[0]).toEqual(job(1));
  });

  it("keeps the first applied date when re-applying", () => {
    const out = applyLocal([{ ...job(1), status: "applied", appliedAt: 10 }], 1, "applied", { leaves: false, now: 50 });
    expect(out[0].appliedAt).toBe(10);
  });

  it("removes the job when the change takes it out of this list", () => {
    expect(ids(applyLocal([job(1), job(2)], 1, "dismissed", { leaves: true, now: 0 }))).toEqual([2]);
  });
});

describe("restoreJob", () => {
  it("undoes only the failed job, keeping other changes made since", () => {
    const before = job(1);
    // job 1's save failed; meanwhile job 2 was checked off successfully
    const current = [{ ...job(1), status: "applied" }, { ...job(2), status: "applied" }];
    const out = restoreJob(current, before, 0);
    expect(out.map((j) => j.status)).toEqual(["new", "applied"]);
  });

  it("puts a failed dismiss back where it was", () => {
    const out = restoreJob([job(1), job(3)], job(2), 1);
    expect(ids(out)).toEqual([1, 2, 3]);
  });

  it("clamps the position if the list has shrunk", () => {
    expect(ids(restoreJob([job(1)], job(9), 5))).toEqual([1, 9]);
  });
});

describe("mergeFromServer", () => {
  it("takes the server's list and data", () => {
    const out = mergeFromServer([job(1, "new", "old title")], [job(1, "new", "new title"), job(2)], new Set());
    expect(out.map((j) => [j.id, j.title])).toEqual([
      [1, "new title"],
      [2, "Job 2"],
    ]);
  });

  it("keeps a job you checked off this visit even though it no longer matches the list", () => {
    const local = [job(1), { ...job(2), status: "applied", appliedAt: 5 }, job(3)];
    const server = [job(1), job(3)]; // the "New" list no longer includes applied jobs
    const out = mergeFromServer(local, server, new Set([2]));
    expect(out.map((j) => [j.id, j.status])).toEqual([
      [1, "new"],
      [2, "applied"],
      [3, "new"],
    ]);
  });

  it("doesn't bring back untouched jobs the server dropped, or ones you dismissed", () => {
    const local = [job(1), job(2)]; // job 3 was dismissed locally, job 2 closed by the worker
    const out = mergeFromServer(local, [job(1)], new Set([3]));
    expect(ids(out)).toEqual([1]);
  });
});

describe("settle", () => {
  const applied = (id: number) => ({ ...job(id), status: "applied", appliedAt: 5 });

  it("drops a checked-off job the server no longer lists, and stops keeping it", () => {
    const touched = new Set([2]);
    const out = settle([job(1), applied(2), job(3)], [job(1), job(3)], touched, 2);
    expect(ids(out)).toEqual([1, 3]);
    expect(touched.has(2)).toBe(false);
  });

  it("keeps the job where the server still lists it (e.g. the Applied page)", () => {
    const touched = new Set([2]);
    const out = settle([job(1), applied(2)], [job(1), applied(2)], touched, 2);
    expect(ids(out)).toEqual([1, 2]);
    expect(touched.has(2)).toBe(false);
  });

  it("leaves every other row as it is locally, including ones still saving", () => {
    const local = [applied(1), applied(2), job(3)];
    const out = settle(local, [job(2), job(3)], new Set([1, 2]), 1);
    expect(out).toEqual([applied(2), job(3)]); // job 2's newer local status isn't overwritten by stale server data
  });
});

describe("leavesList", () => {
  it("drops dismissed and closed jobs from every list", () => {
    for (const queueActions of [false, true]) {
      expect(leavesList("dismissed", queueActions)).toBe(true);
      expect(leavesList("closed", queueActions)).toBe(true);
    }
  });

  it("drops queue rows on anything but queued, and keeps other lists' rows", () => {
    expect(leavesList("applied", true)).toBe(true);
    expect(leavesList("seen", true)).toBe(true);
    expect(leavesList("queued", true)).toBe(false);
    expect(leavesList("applied", false)).toBe(false);
    expect(leavesList("seen", false)).toBe(false);
  });
});

describe("canMarkClosed", () => {
  it("is for jobs you haven't applied to that aren't closed yet", () => {
    expect(["new", "seen", "queued", "dismissed"].every((s) => canMarkClosed(s as never))).toBe(true);
    expect(canMarkClosed("applied")).toBe(false);
    expect(canMarkClosed("closed")).toBe(false);
  });
});
