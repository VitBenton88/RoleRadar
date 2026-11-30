import { describe, expect, it } from "vitest";
import { dedupeHash, htmlToText, normalizeCompany } from "@/lib/pipeline/normalize";

describe("dedupeHash", () => {
  it("ignores case, padding, whitespace and Sr./Senior", () => {
    expect(dedupeHash({ company: "Acme", title: "Sr. Frontend Engineer", locClass: "remote_us" })).toBe(
      dedupeHash({ company: " acme ", title: "Senior  Frontend Engineer", locClass: "remote_us" }),
    );
  });

  it("differs when the title differs", () => {
    expect(dedupeHash({ company: "Acme", title: "Frontend Engineer", locClass: "remote_us" })).not.toBe(
      dedupeHash({ company: "Acme", title: "Backend Engineer", locClass: "remote_us" }),
    );
  });

  it("matches the same role across sources that word the company and location differently", () => {
    const a = dedupeHash({ company: "Acme", title: "Frontend Engineer", locClass: "remote_us" }); // Greenhouse "Remote - US"
    const b = dedupeHash({ company: "Acme, Inc.", title: "Frontend Engineer", locClass: "remote_us" }); // Remotive "USA"
    const c = dedupeHash({ company: "Acme (YC W22)", title: "Frontend Engineer", locClass: "remote_us" }); // HN
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it("keeps remote and South Florida versions of a role apart", () => {
    expect(dedupeHash({ company: "Acme", title: "Frontend Engineer", locClass: "remote_us" })).not.toBe(
      dedupeHash({ company: "Acme", title: "Frontend Engineer", locClass: "south_florida" }),
    );
  });
});

describe("normalizeCompany", () => {
  it.each([
    ["Acme, Inc.", "acme"],
    ["Acme Inc", "acme"],
    ["Acme LLC", "acme"],
    ["Acme (YC W22)", "acme"],
    ["Creative Force ", "creative force"],
    ["Acme Corp.", "acme"],
  ])("%s → %s", (input, expected) => expect(normalizeCompany(input)).toBe(expected));
});

describe("htmlToText", () => {
  it("decodes escaped HTML before stripping tags", () => {
    expect(htmlToText("&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;")).toBe("Hi & bye");
  });

  it("keeps block boundaries as spaces and decodes numeric entities", () => {
    expect(htmlToText("<p>One</p><p>Two&#39;s&nbsp;&#x2014; done</p>")).toBe("One Two's — done");
  });
});
