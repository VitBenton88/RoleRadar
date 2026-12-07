import { describe, expect, it } from "vitest";
import { createUsajobs, USAJOBS_QUERIES } from "@/lib/sources/usajobs";
import { SourceError } from "@/lib/sources/http";
import { PartialFetchError } from "@/lib/sources/types";
import { fixture } from "../helpers/fetch";

const creds = { apiKey: "test-key", email: "me@example.com" };

/** Records each request's URL and headers; answers with `respond(url)`. */
function recordingFetch(respond: (url: string) => { body: unknown; status?: number }) {
  const calls: { url: string; headers: Headers }[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, headers: new Headers(init?.headers) });
    const r = respond(url);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as typeof fetch;
  return Object.assign(fn, { calls });
}

const empty = { SearchResult: { SearchResultItems: [] } };

describe("usajobs", () => {
  it("runs the remote and South Florida searches with the API key and email headers", async () => {
    const f = recordingFetch(() => ({ body: empty }));
    await createUsajobs(creds).fetchAll(f);
    expect(f.calls).toHaveLength(USAJOBS_QUERIES.length);
    const [remote, local] = f.calls.map((c) => new URL(c.url));
    expect(remote.origin + remote.pathname).toBe("https://data.usajobs.gov/api/search");
    expect(Object.fromEntries(remote.searchParams)).toMatchObject({ JobCategoryCode: "2210", RemoteIndicator: "True", Fields: "Full" });
    expect(Object.fromEntries(local.searchParams)).toMatchObject({ JobCategoryCode: "2210", LocationName: "Miami, Florida", Radius: "75" });
    for (const c of f.calls) {
      expect(c.headers.get("authorization-key")).toBe("test-key");
      expect(c.headers.get("user-agent")).toBe("me@example.com");
    }
  });

  it("maps postings, marks remote-search results remote, and skips malformed items", async () => {
    const f = recordingFetch((url) => ({ body: url.includes("RemoteIndicator") ? fixture("usajobs.json") : empty }));
    const jobs = await createUsajobs(creds).fetchAll(f);
    expect(jobs.map((j) => j.title)).toEqual(["IT Specialist (APPSW)", "Front End Developer", "Supervisory IT Specialist (APPSW)"]);
    expect(jobs[0]).toMatchObject({
      source: "usajobs",
      ats: "other",
      company: "Veterans Affairs, Office of Information and Technology",
      locationText: "Anywhere in the U.S. (remote job)",
      remote: true,
      applyUrl: "https://www.usajobs.gov/GetJob/ViewDetails/800001",
      postedAt: Date.parse("2026-11-28T00:00:00.0000"),
    });
    expect(jobs[0].description).toBe("Build veteran-facing web apps.\n\nDevelop UI components\nWrite tests\n\nExperience building web applications with React.");
    expect(jobs[1]).toMatchObject({
      company: "Department of Homeland Security",
      locationText: "Miami, Florida; Washington, District of Columbia",
      description: "Front end work.\n\nBuilds accessible pages.",
    });
  });

  it("doesn't mark local-search results remote, and drops a posting both searches return", async () => {
    const f = recordingFetch(() => ({ body: fixture("usajobs.json") }));
    const jobs = await createUsajobs(creds).fetchAll(f);
    expect(jobs).toHaveLength(3);
    expect(jobs.every((j) => j.remote)).toBe(true); // first seen in the remote search

    const localOnly = recordingFetch((url) => ({ body: url.includes("RemoteIndicator") ? empty : fixture("usajobs.json") }));
    expect((await createUsajobs(creds).fetchAll(localOnly)).some((j) => j.remote)).toBe(false);
  });

  it("refuses to run without a key or email", async () => {
    await expect(createUsajobs({ apiKey: undefined, email: "me@example.com" }).fetchAll(recordingFetch(() => ({ body: empty })))).rejects.toBeInstanceOf(SourceError);
    await expect(createUsajobs({ apiKey: "k", email: "" }).fetchAll(recordingFetch(() => ({ body: empty })))).rejects.toBeInstanceOf(SourceError);
  });

  it("still runs the second search when the first fails, and keeps its jobs", async () => {
    const f = recordingFetch((url) => (url.includes("RemoteIndicator") ? { body: {}, status: 401 } : { body: fixture("usajobs.json") }));
    const err = await createUsajobs(creds).fetchAll(f).catch((e) => e);
    expect(err).toBeInstanceOf(PartialFetchError);
    expect((err as PartialFetchError).jobs).toHaveLength(3);
    expect((err as PartialFetchError).jobs.every((j) => !j.remote)).toBe(true);
  });

  it("fails outright when every search fails", async () => {
    const f = recordingFetch(() => ({ body: {}, status: 401 }));
    const err = await createUsajobs(creds).fetchAll(f).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
  });

  it("pages past the 500-result limit, up to 3 pages a search", async () => {
    const page = (n: number, all: number) => ({
      SearchResult: {
        SearchResultCountAll: all,
        SearchResultItems: [{ MatchedObjectDescriptor: { PositionTitle: `Job ${n}`, PositionURI: `https://www.usajobs.gov/GetJob/ViewDetails/${all}-${n}` } }],
      },
    });
    const pageOf = (url: string) => Number(new URL(url).searchParams.get("Page") ?? "1");
    const f = recordingFetch((url) => ({ body: url.includes("RemoteIndicator") ? page(pageOf(url), 1200) : page(pageOf(url), 9000) }));
    const jobs = await createUsajobs(creds).fetchAll(f);
    const pages = (remote: boolean) =>
      f.calls.filter((c) => c.url.includes("RemoteIndicator") === remote).map((c) => pageOf(c.url));
    expect(pages(true)).toEqual([1, 2, 3]); // 1200 results = 3 pages of 500
    expect(pages(false)).toEqual([1, 2, 3]); // 9000 would be 18 pages: capped
    expect(jobs).toHaveLength(6);
  });

  it("treats a null response as no results", async () => {
    const f = recordingFetch(() => ({ body: null }));
    expect(await createUsajobs(creds).fetchAll(f)).toEqual([]);
  });

  it("keeps the first search's jobs when the second fails", async () => {
    const f = recordingFetch((url) => (url.includes("RemoteIndicator") ? { body: fixture("usajobs.json") } : { body: {}, status: 401 }));
    const err = await createUsajobs(creds).fetchAll(f).catch((e) => e);
    expect(err).toBeInstanceOf(PartialFetchError);
    expect((err as PartialFetchError).jobs).toHaveLength(3);
  });
});
