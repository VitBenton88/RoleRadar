import { describe, expect, it } from "vitest";
import { compareSnapshots, decideUpdate, newJobsLabel, reconnectDelay, type LiveSnapshot } from "@/lib/live-state";

const snap = (over: Partial<LiveSnapshot> = {}): LiveSnapshot => ({ jobs: "j1", status: "s1", newIds: [1, 2], ...over });

describe("compareSnapshots", () => {
  it("reports nothing when nothing changed", () => {
    expect(compareSnapshots(snap(), snap())).toEqual({ jobsChanged: false, statusChanged: false, newJobs: 0 });
  });

  it("counts only new jobs the page isn't showing yet", () => {
    // Job 1 was opened elsewhere (gone from the new list); 3 and 4 arrived.
    const next = snap({ jobs: "j2", newIds: [2, 3, 4] });
    expect(compareSnapshots(snap(), next)).toEqual({ jobsChanged: true, statusChanged: false, newJobs: 2 });
  });

  it("separates worker activity from job changes", () => {
    expect(compareSnapshots(snap(), snap({ status: "s2" }))).toEqual({ jobsChanged: false, statusChanged: true, newJobs: 0 });
  });
});

describe("decideUpdate", () => {
  it("holds job changes behind the bar instead of refreshing", () => {
    expect(decideUpdate(snap(), snap({ jobs: "j2", newIds: [1, 2, 3], status: "s2" }))).toEqual({ pending: 1, refresh: false });
  });

  it("refreshes quietly on worker activity alone", () => {
    expect(decideUpdate(snap(), snap({ status: "s2" }))).toEqual({ pending: null, refresh: true });
  });

  it("drops the bar when job lists are back to what the page shows", () => {
    // A job arrived and was pruned again before Show was clicked.
    expect(decideUpdate(snap(), snap())).toEqual({ pending: null, refresh: false });
  });
});

describe("newJobsLabel", () => {
  it("names how many jobs arrived", () => {
    expect(newJobsLabel(1)).toBe("1 new job");
    expect(newJobsLabel(5)).toBe("5 new jobs");
  });

  it("says jobs changed when none are new (scored, closed or pruned)", () => {
    expect(newJobsLabel(0)).toBe("Jobs updated");
  });
});

describe("reconnectDelay", () => {
  it("starts at a second and doubles", () => {
    expect([0, 1, 2, 3].map(reconnectDelay)).toEqual([1000, 2000, 4000, 8000]);
  });

  it("caps at 30 seconds", () => {
    expect(reconnectDelay(5)).toBe(30_000);
    expect(reconnectDelay(50)).toBe(30_000);
  });
});
