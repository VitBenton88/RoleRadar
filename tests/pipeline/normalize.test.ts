import { describe, expect, it } from "vitest";
import { dedupeHash, htmlToText } from "@/lib/pipeline/normalize";

describe("dedupeHash", () => {
  it("ignores case, padding, whitespace and Sr./Senior", () => {
    expect(dedupeHash({ company: "Acme", title: "Sr. Frontend Engineer", locationText: "Remote" })).toBe(
      dedupeHash({ company: " acme ", title: "Senior  Frontend Engineer", locationText: "remote" }),
    );
  });

  it("differs when the title differs", () => {
    expect(dedupeHash({ company: "Acme", title: "Frontend Engineer", locationText: "Remote" })).not.toBe(
      dedupeHash({ company: "Acme", title: "Backend Engineer", locationText: "Remote" }),
    );
  });
});

describe("htmlToText", () => {
  it("decodes escaped HTML before stripping tags", () => {
    expect(htmlToText("&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;")).toBe("Hi & bye");
  });

  it("keeps block boundaries as spaces and decodes numeric entities", () => {
    expect(htmlToText("<p>One</p><p>Two&#39;s&nbsp;&#x2014; done</p>")).toBe("One Two's — done");
  });
});
