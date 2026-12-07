import { describe, expect, it } from "vitest";
import { jobViewHref, parseJobView } from "@/lib/job-views";

describe("parseJobView", () => {
  it("defaults to the all-jobs view", () => {
    expect(parseJobView({})).toBe("all");
    expect(parseJobView({ view: "" })).toBe("all");
  });

  it("reads the applied view, trimmed, and the first of repeated params", () => {
    expect(parseJobView({ view: "applied" })).toBe("applied");
    expect(parseJobView({ view: " applied " })).toBe("applied");
    expect(parseJobView({ view: ["applied", "all"] })).toBe("applied");
  });

  it("treats anything unknown as all jobs", () => {
    expect(parseJobView({ view: "dismissed" })).toBe("all");
    expect(parseJobView({ view: "Applied" })).toBe("all");
  });
});

describe("jobViewHref", () => {
  it("links each view without carrying the other view's filters", () => {
    expect(jobViewHref("all")).toBe("/jobs");
    expect(jobViewHref("applied")).toBe("/jobs?view=applied");
  });
});
