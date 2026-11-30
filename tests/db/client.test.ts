import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { jobs } from "@/lib/db/schema";
import { testDb } from "../helpers/db";

describe("db client", () => {
  it("migrates and round-trips a job", async () => {
    const db = await testDb();
    await db.insert(jobs).values({
      dedupeHash: "h1",
      company: "Acme",
      title: "Frontend Engineer",
      locationText: "Remote - US",
      locClass: "remote_us",
      remote: true,
      description: "",
      applyUrl: "https://example.com/1",
      ats: "greenhouse",
      firstSeenAt: 1,
      sources: ["greenhouse"],
    });
    const [row] = await db.select().from(jobs).where(eq(jobs.dedupeHash, "h1"));
    expect(row.title).toBe("Frontend Engineer");
    expect(row.status).toBe("new");
    expect(row.sources).toEqual(["greenhouse"]);
  });
});
