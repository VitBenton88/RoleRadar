import { describe, expect, it } from "vitest";
import { parseJobFilters } from "@/lib/filters";

describe("parseJobFilters", () => {
  it("defaults to active jobs (new, seen, queued)", () => {
    expect(parseJobFilters({})).toEqual({ status: ["new", "seen", "queued"]});
  });

  it("parses q, loc, minScore and a single status", () => {
    expect(parseJobFilters({ q: " react ", loc: "south_florida", minScore: "80", status: "applied" })).toEqual({
      q: "react",
      locClass: "south_florida",
      minScore: 80,
      status: ["applied"],
    });
  });

  it("ignores invalid values and takes the first of repeated params", () => {
    expect(parseJobFilters({ loc: "mars", minScore: "abc", status: ["bogus"], q: ["a", "b"] })).toEqual({
      q: "a",
      status: ["new", "seen", "queued"],
    });
  });

  it("status=all includes every status", () => {
    expect(parseJobFilters({ status: "all" })).toEqual({});
  });

  it("has no sort option: lists are always best match first", () => {
    expect(parseJobFilters({ sort: "newest" })).not.toHaveProperty("sort");
  });
});

describe("showing jobs 50 at a time", () => {
  it("reads ?show= as a multiple of 50 between 50 and 300", async () => {
    const { shownCount } = await import("@/lib/filters");
    expect(shownCount({})).toBe(50);
    expect(shownCount({ show: "100" })).toBe(100);
    expect(shownCount({ show: "120" })).toBe(100);
    expect(shownCount({ show: "5000" })).toBe(300);
    expect(shownCount({ show: "abc" })).toBe(50);
  });

  it("builds the Show more link keeping the current filters", async () => {
    const { showMoreHref } = await import("@/lib/filters");
    expect(showMoreHref({ q: "react", status: "all", show: "50" }, 100)).toBe("/jobs?q=react&status=all&show=100");
    expect(showMoreHref({ tag: ["a", "b"] }, 100)).toBe("/jobs?tag=a&show=100");
  });
});

describe("parsePage", () => {
  it("reads ?page= as a whole number from 1, defaulting to 1", async () => {
    const { parsePage } = await import("@/lib/filters");
    expect(parsePage({})).toBe(1);
    expect(parsePage({ page: "3" })).toBe(3);
    expect(parsePage({ page: ["3", "4"] })).toBe(3);
    for (const page of ["abc", "0", "-2", "2.5", "", "1e3"]) expect(parsePage({ page })).toBe(1);
  });
});
