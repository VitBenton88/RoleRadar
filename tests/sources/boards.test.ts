import { describe, expect, it } from "vitest";
import { hn, parseHnComment } from "@/lib/sources/hn";
import { remoteok } from "@/lib/sources/remoteok";
import { remotive } from "@/lib/sources/remotive";
import { SourceError } from "@/lib/sources/types";
import { fixture, routeFetch, stubFetch } from "../helpers/fetch";

describe("remotive", () => {
  it("maps software-dev jobs as remote", async () => {
    const f = stubFetch(fixture("remotive.json"));
    const jobs = await remotive.fetchAll(f);
    expect(f.calls[0]).toBe("https://remotive.com/api/remote-jobs?category=software-dev");
    expect(jobs).toHaveLength(2);
    expect(jobs[1]).toMatchObject({
      source: "remotive",
      ats: "other",
      company: "Acme",
      title: "Senior React Engineer",
      locationText: "USA",
      remote: true,
      description: "Ship & iterate",
    });
    expect(typeof jobs[1].postedAt).toBe("number");
  });
});

describe("remoteok", () => {
  it("skips the legal notice element and defaults an empty location to Remote", async () => {
    const data = fixture("remoteok.json");
    const jobs = await remoteok.fetchAll(stubFetch(data));
    expect(jobs).toHaveLength(data.length - 1);
    expect(jobs[1]).toMatchObject({ title: "Full Stack Developer", locationText: "Remote", remote: true, source: "remoteok" });
    expect(typeof jobs[1].postedAt).toBe("number");
  });
});

describe("parseHnComment", () => {
  it("reads Company | Role | Location from the first line", () => {
    expect(parseHnComment("Acme | Senior Frontend Engineer | REMOTE (US) | $150k")).toEqual({
      company: "Acme",
      title: "Senior Frontend Engineer",
      locationText: "REMOTE (US)",
    });
  });

  it("returns null when no segment is a relevant title", () => {
    expect(parseHnComment("Synteq | Growth Lead & Systems Administrator | Austin, TX | REMOTE (US)")).toBeNull();
  });

  it("ignores a prose sentence that merely mentions a role", () => {
    expect(
      parseHnComment(
        "Sumble | Full-time Sumble is the newco from the founders of Kaggle. We are hiring full-stack engineers, ai/ml engineers, growth/marketing, sales | Remote (US)",
      ),
    ).toBeNull();
  });

  it("collects every location-looking segment", () => {
    expect(parseHnComment("Bolt | Full-Stack Engineer | Miami, FL | ONSITE | Full-time, 4 days")?.locationText).toBe(
      "Miami, FL; ONSITE",
    );
  });
});

describe("hn", () => {
  it("uses the latest 'Who is hiring?' thread (not 'wants to be hired') and keeps relevant comments", async () => {
    const f = routeFetch({
      "search_by_date": { body: fixture("hn-search.json") },
      "items/50338728": { body: fixture("hn-items.json") },
    });
    const jobs = await hn.fetchAll(f);
    expect(jobs.map((j) => j.title)).toEqual(["Senior Frontend Engineer", "Founding Engineer, Full-Stack (React/TS)"]);
    expect(jobs[0]).toMatchObject({
      source: "hn",
      company: "Acme",
      locationText: "REMOTE (US)",
      applyUrl: "https://news.ycombinator.com/item?id=1",
      description: "Acme | Senior Frontend Engineer | REMOTE (US) | $150k\n\nWe build things & stuff.",
      postedAt: 1793635303000,
    });
  });

  it("throws SourceError when no hiring thread is found", async () => {
    await expect(hn.fetchAll(stubFetch({ hits: [] }))).rejects.toBeInstanceOf(SourceError);
  });
});
