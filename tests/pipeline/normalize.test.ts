import { describe, expect, it } from "vitest";
import { dedupeHash, excerpt, fixMojibake, htmlToBlocks, htmlToText, normalizeCompany, tidyDescription } from "@/lib/pipeline/normalize";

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

describe("htmlToBlocks", () => {
  it("keeps paragraphs and list items on their own lines for the job page", () => {
    expect(htmlToBlocks("<p>About us</p><ul><li>React</li><li>TypeScript</li></ul><p>Apply<br>now</p>")).toBe(
      "About us\n\n• React\n• TypeScript\n\nApply\nnow",
    );
  });

  it("decodes escaped HTML and collapses runs of blank lines and spaces", () => {
    expect(htmlToBlocks("&lt;p&gt;A  &amp;amp;   B&lt;/p&gt;\n\n\n&lt;p&gt;C&lt;/p&gt;")).toBe("A & B\n\nC");
  });
});

describe("fixMojibake", () => {
  it("repairs UTF-8 text that was decoded as Windows-1252", () => {
    expect(fixMojibake("Front-End Developer â€“ 100% Remote")).toBe("Front-End Developer – 100% Remote");
    expect(fixMojibake("Weâ€™re hiring a SeÃ±or dev")).toBe("We’re hiring a Señor dev");
  });

  it("leaves correct text alone, including real accented characters", () => {
    for (const ok of ["Café – Señor", "Frontend Engineer", "Ã alone is odd but valid", "naïve résumé"]) {
      expect(fixMojibake(ok)).toBe(ok);
    }
  });
});

describe("tidyDescription", () => {
  it("joins a lone bullet to its text and keeps list items together", () => {
    const raw = "Key Responsibilities\n•\n\nBuild UIs.\n•\n\nReview code.\n• Required Skills\n•\n\nReact.\n\n\n\nHow to Apply";
    expect(tidyDescription(raw)).toBe(
      "Key Responsibilities\n• Build UIs.\n• Review code.\n• Required Skills\n• React.\n\nHow to Apply",
    );
  });

  it("handles a doubled bullet marker like \"• *\"", () => {
    expect(tidyDescription("Duties\n• *\n\nBuild UIs.\n• *\n\nShip.")).toBe("Duties\n• Build UIs.\n• Ship.");
  });

  it("leaves ordinary paragraphs alone apart from extra blank lines", () => {
    expect(tidyDescription("  First para.\r\n\r\nSecond para.  ")).toBe("First para.\n\nSecond para.");
  });
});

describe("excerpt", () => {
  it("leaves short text whole, tidied", () => {
    expect(excerpt("•\n\nBuild UIs.", 800)).toEqual({ text: "• Build UIs.", truncated: false });
  });

  it("cuts at a word boundary and stays within max, ellipsis included", () => {
    const { text, truncated } = excerpt("alpha beta gamma delta", 13);
    expect(truncated).toBe(true);
    expect(text).toBe("alpha beta…");
    expect(text.length).toBeLessThanOrEqual(13);
  });

  it("prefers ending at a paragraph break near the limit", () => {
    const para = "First paragraph of text here.";
    const { text } = excerpt(`${para}\n\nSecond paragraph that runs long`, para.length + 12);
    expect(text).toBe(`${para}…`);
  });

  it("returns empty text for an empty description", () => {
    expect(excerpt("", 800)).toEqual({ text: "", truncated: false });
  });
});
