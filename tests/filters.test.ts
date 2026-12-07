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
