import { describe, expect, it } from "vitest";
import { parseJobFilters } from "@/lib/filters";

describe("parseJobFilters", () => {
  it("defaults to active jobs (new, seen, queued)", () => {
    expect(parseJobFilters({})).toEqual({ status: ["new", "seen", "queued"], sort: "newest" });
  });

  it("parses q, loc, minScore and a single status", () => {
    expect(parseJobFilters({ q: " react ", loc: "south_florida", minScore: "80", status: "applied" })).toEqual({
      q: "react",
      locClass: "south_florida",
      minScore: 80,
      status: ["applied"],
      sort: "newest",
    });
  });

  it("ignores invalid values and takes the first of repeated params", () => {
    expect(parseJobFilters({ loc: "mars", minScore: "abc", status: ["bogus"], q: ["a", "b"] })).toEqual({
      q: "a",
      status: ["new", "seen", "queued"],
      sort: "newest",
    });
  });

  it("status=all includes every status", () => {
    expect(parseJobFilters({ status: "all" })).toEqual({ sort: "newest" });
  });

  it("sorts newest first by default, by score on request, and ignores unknown sorts", () => {
    expect(parseJobFilters({ sort: "score" }).sort).toBe("score");
    expect(parseJobFilters({ sort: "random" }).sort).toBe("newest");
  });
});
