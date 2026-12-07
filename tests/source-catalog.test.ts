import { describe, expect, it } from "vitest";
import { SOURCE_SCHEDULES } from "@/lib/schedule";
import { SOURCE_CATALOG } from "@/lib/source-catalog";

describe("SOURCE_CATALOG", () => {
  it("has a toggle for every scheduled source, and nothing else", () => {
    const scheduled = SOURCE_SCHEDULES.flatMap((s) => s.sources).sort();
    expect(SOURCE_CATALOG.map((s) => s.name).sort()).toEqual(scheduled);
  });

  it("is on by default except government jobs", () => {
    expect(SOURCE_CATALOG.filter((s) => !s.defaultOn).map((s) => s.name)).toEqual(["usajobs"]);
  });
});
