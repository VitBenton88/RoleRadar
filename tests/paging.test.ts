import { describe, expect, it } from "vitest";
import { pageHref, pageWindow, parsePage } from "@/lib/paging";

describe("parsePage", () => {
  it("reads ?page= as a whole number from 1, defaulting to 1", () => {
    expect(parsePage({})).toBe(1);
    expect(parsePage({ page: "3" })).toBe(3);
    expect(parsePage({ page: ["3", "4"] })).toBe(3);
    for (const page of ["abc", "0", "-2", "2.5", "", "1e3"]) expect(parsePage({ page })).toBe(1);
  });
});

describe("pageWindow", () => {
  it("has one empty page when there is nothing", () => {
    expect(pageWindow(0, 4, 20)).toEqual({ page: 1, pageCount: 1, offset: 0, from: 0, to: 0, total: 0 });
  });

  it("splits a total into pages, the last one short", () => {
    expect(pageWindow(57, 1, 20)).toEqual({ page: 1, pageCount: 3, offset: 0, from: 1, to: 20, total: 57 });
    expect(pageWindow(57, 3, 20)).toEqual({ page: 3, pageCount: 3, offset: 40, from: 41, to: 57, total: 57 });
  });

  it("clamps a page past the end to the last page, and below 1 to the first", () => {
    expect(pageWindow(57, 99, 20).page).toBe(3);
    expect(pageWindow(57, 0, 20).page).toBe(1);
    expect(pageWindow(57, -5, 20).page).toBe(1);
  });
});

describe("pageHref", () => {
  it("keeps the other params and drops page for page 1", () => {
    expect(pageHref("/jobs", { q: "react", loc: "remote_us", page: "3" }, 2)).toBe("/jobs?q=react&loc=remote_us&page=2");
    expect(pageHref("/jobs", { q: "react", page: "3" }, 1)).toBe("/jobs?q=react");
    expect(pageHref("/jobs", { view: "applied", page: "1" }, 2)).toBe("/jobs?view=applied&page=2");
  });

  it("takes the first of repeated params, skips empty ones, and adds a hash", () => {
    expect(pageHref("/jobs", { tag: ["a", "b"], q: "" }, 2)).toBe("/jobs?tag=a&page=2");
    expect(pageHref("/", {}, 1, "new-heading")).toBe("/#new-heading");
    expect(pageHref("/", {}, 2, "new-heading")).toBe("/?page=2#new-heading");
  });
});
