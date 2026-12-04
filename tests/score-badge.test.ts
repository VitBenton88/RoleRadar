import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScoreBadge } from "@/components/score-badge";

const render = (props: Parameters<typeof ScoreBadge>[0]) => renderToStaticMarkup(createElement(ScoreBadge, props));

describe("ScoreBadge", () => {
  it("labels the number for screen readers, which skip the bare digits", () => {
    const html = render({ score: 92 });
    expect(html).toContain('<span class="sr-only">Fit score 92 out of 100</span>');
    expect(html).toContain('<span aria-hidden="true">92</span>');
  });

  it("says when a job isn't scored yet", () => {
    const html = render({ score: null });
    expect(html).toContain('<span class="sr-only">Not scored yet</span>');
    expect(html).toContain('<span aria-hidden="true">—</span>');
  });

  it("can leave the label out where a heading already says it", () => {
    expect(render({ score: 92, label: false })).not.toContain("sr-only");
  });
});
