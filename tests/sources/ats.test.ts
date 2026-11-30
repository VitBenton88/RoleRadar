import { describe, expect, it } from "vitest";
import { ashby } from "@/lib/sources/ashby";
import { greenhouse } from "@/lib/sources/greenhouse";
import { lever } from "@/lib/sources/lever";
import { SourceError } from "@/lib/sources/types";
import { workable } from "@/lib/sources/workable";
import { fixture, stubFetch } from "../helpers/fetch";

describe("greenhouse", () => {
  it("maps the board API and decodes escaped HTML content", async () => {
    const f = stubFetch(fixture("greenhouse.json"));
    const jobs = await greenhouse.fetchCompany("vercel", "Vercel", f);
    expect(f.calls[0]).toBe("https://boards-api.greenhouse.io/v1/boards/vercel/jobs?content=true");
    expect(jobs).toHaveLength(2);
    const fe = jobs[1];
    expect(fe).toMatchObject({
      source: "greenhouse",
      ats: "greenhouse",
      company: "Vercel",
      companySlug: "vercel",
      title: "Senior Frontend Engineer",
      locationText: "Remote - United States",
      description: "Build & ship UIs",
    });
    expect(new URL(fe.applyUrl).host).toMatch(/greenhouse\.io$/);
    expect(typeof fe.postedAt).toBe("number");
  });
});

describe("lever", () => {
  it("maps postings with all locations and the remote workplace type", async () => {
    const f = stubFetch(fixture("lever.json"));
    const jobs = await lever.fetchCompany("spotify", "Spotify", f);
    expect(f.calls[0]).toBe("https://api.lever.co/v0/postings/spotify?mode=json");
    const fs = jobs[1];
    expect(fs).toMatchObject({ ats: "lever", title: "Senior Fullstack Engineer", remote: true, locationText: "Remote - US; New York, NY" });
    expect(new URL(fs.applyUrl).host).toBe("jobs.lever.co");
    expect(typeof fs.postedAt).toBe("number");
    expect(jobs[0].remote).toBe(false);
  });
});

describe("ashby", () => {
  it("maps jobs including secondary locations", async () => {
    const f = stubFetch(fixture("ashby.json"));
    const jobs = await ashby.fetchCompany("linear", "Linear", f);
    expect(f.calls[0]).toBe("https://api.ashbyhq.com/posting-api/job-board/linear");
    expect(jobs[0]).toMatchObject({ ats: "ashby", remote: true, locationText: "Europe" });
    expect(jobs[1]).toMatchObject({ title: "Senior Frontend Engineer", remote: false, locationText: "Miami, FL; Remote - US" });
    expect(new URL(jobs[1].applyUrl).host).toBe("jobs.ashbyhq.com");
    expect(typeof jobs[1].postedAt).toBe("number");
  });
});

describe("workable", () => {
  it("maps widget jobs with city, state and country", async () => {
    const f = stubFetch(fixture("workable.json"));
    const jobs = await workable.fetchCompany("huggingface", "Hugging Face", f);
    expect(f.calls[0]).toBe("https://apply.workable.com/api/v1/widget/accounts/huggingface");
    expect(jobs[1]).toMatchObject({ ats: "workable", remote: true, locationText: "New York, New York, United States" });
    expect(new URL(jobs[1].applyUrl).host).toBe("apply.workable.com");
    expect(typeof jobs[1].postedAt).toBe("number");
  });
});

describe("errors", () => {
  it.each([greenhouse, lever, ashby, workable])("$name throws SourceError on 404", async (src) => {
    const err = await src.fetchCompany("gone", "Gone", stubFetch({}, 404)).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err).toMatchObject({ slug: "gone", status: 404 });
  });
});

describe("network failures", () => {
  it("wraps a thrown fetch (timeout, DNS) in SourceError with null status", async () => {
    const boom = (async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }) as unknown as typeof fetch;
    const err = await greenhouse.fetchCompany("slow", "Slow", boom).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err).toMatchObject({ slug: "slow", status: null });
    expect(err.message).toMatch(/timeout/);
  });
});

describe("retries", () => {
  const ok = fixture("lever.json");
  function flaky(failures: (() => Response | Promise<never>)[]) {
    let i = 0;
    const fn = (async () => {
      const f = failures[i++];
      return f ? f() : new Response(JSON.stringify(ok), { status: 200 });
    }) as unknown as typeof fetch;
    return Object.assign(fn, { count: () => i });
  }
  const timeout = () => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
  const truncated = () => new Response('[{"text":"Front', { status: 200 });

  it("retries once after a timeout", async () => {
    const f = flaky([timeout]);
    expect(await lever.fetchCompany("zoox", "Zoox", f)).toHaveLength(2);
    expect(f.count()).toBe(2);
  });

  it("retries once after a cut-off (invalid JSON) response", async () => {
    const f = flaky([truncated]);
    expect(await lever.fetchCompany("zoox", "Zoox", f)).toHaveLength(2);
  });

  it("retries a 5xx but not a 404", async () => {
    const five = flaky([() => new Response("", { status: 502 })]);
    expect(await lever.fetchCompany("zoox", "Zoox", five)).toHaveLength(2);
    const four = flaky([() => new Response("", { status: 404 }), () => new Response("", { status: 404 })]);
    await expect(lever.fetchCompany("gone", "Gone", four)).rejects.toBeInstanceOf(SourceError);
    expect(four.count()).toBe(1);
  });

  it("gives up after the retry also fails", async () => {
    const f = flaky([timeout, timeout]);
    await expect(lever.fetchCompany("zoox", "Zoox", f)).rejects.toThrow(/timeout/);
    expect(f.count()).toBe(2);
  });
});
