import { describe, expect, it } from "vitest";
import { JOB_VIEWS, jobViewHref, parseJobView } from "@/lib/job-views";

describe("parseJobView", () => {
  it("defaults to the applied view", () => {
    expect(parseJobView({})).toBe("applied");
    expect(parseJobView({ view: "" })).toBe("applied");
  });

  it("reads the all-jobs view, trimmed, and the first of repeated params", () => {
    expect(parseJobView({ view: "all" })).toBe("all");
    expect(parseJobView({ view: " all " })).toBe("all");
    expect(parseJobView({ view: ["all", "applied"] })).toBe("all");
  });

  it("treats anything unknown as applied", () => {
    expect(parseJobView({ view: "dismissed" })).toBe("applied");
    expect(parseJobView({ view: "All" })).toBe("applied");
  });
});

describe("jobViewHref", () => {
  it("links each view without carrying the other view's filters", () => {
    expect(jobViewHref("applied")).toBe("/jobs");
    expect(jobViewHref("all")).toBe("/jobs?view=all");
  });
});

describe("JOB_VIEWS", () => {
  it("puts Applied first, the default tab", () => {
    expect(JOB_VIEWS[0]).toBe("applied");
  });
});
