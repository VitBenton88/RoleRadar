import { describe, expect, it } from "vitest";
import { isActiveLink, NAV_LINKS } from "@/lib/nav";

const active = (pathname: string) => NAV_LINKS.filter((l) => isActiveLink(l.href, pathname)).map((l) => l.label);

describe("isActiveLink", () => {
  it("matches the dashboard only on /", () => {
    expect(active("/")).toEqual(["Dashboard"]);
    expect(isActiveLink("/", "/jobs")).toBe(false);
  });

  it("matches a section and the pages under it", () => {
    expect(active("/jobs")).toEqual(["Jobs"]);
    expect(active("/jobs/123")).toEqual(["Jobs"]);
    expect(active("/settings")).toEqual(["Settings"]);
  });

  it("keeps Profile and Settings apart", () => {
    expect(active("/profile")).toEqual(["Profile"]);
    expect(active("/settings")).toEqual(["Settings"]);
  });

  it("doesn't match a different path that shares a prefix", () => {
    expect(isActiveLink("/jobs", "/jobsearch")).toBe(false);
  });
});
