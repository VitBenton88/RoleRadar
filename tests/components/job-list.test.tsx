// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { JobList } from "@/components/job-list";
import { patchStatus } from "@/lib/job-status-client";
import type { JobListItem } from "@/lib/repo/jobs";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/job-status-client", () => ({
  patchStatus: vi.fn(async () => true),
  markSeen: vi.fn(async () => true),
  restoreStatus: vi.fn(),
}));

const NOW = Date.UTC(2026, 11, 1);

const job = (id: number): JobListItem => ({
  id,
  companyId: null,
  company: `Company ${id}`,
  title: `Job ${id}`,
  locationText: "Remote, US",
  locClass: "remote_us",
  remote: true,
  applyUrl: `https://example.com/${id}`,
  ats: "other",
  postedAt: NOW,
  firstSeenAt: NOW,
  sources: ["test"],
  status: "seen",
  appliedAt: null,
  closedByUser: false,
  scoreFailures: 0,
  score: null,
  salary: null,
});

const press = (key: string) => act(() => void fireEvent.keyDown(window, { key }));

beforeAll(() => {
  // jsdom has no layout, so no scrollIntoView.
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("JobList shortcuts", () => {
  it("act on the last row after the list shrinks under the focus", async () => {
    const five = [1, 2, 3, 4, 5].map(job);
    const { rerender } = render(<JobList jobs={five} now={NOW} keyboard empty="None" />);
    for (let i = 0; i < 4; i++) press("j");

    // A refresh drops rows 3 to 5 while the focus is on row 5.
    rerender(<JobList jobs={five.slice(0, 2)} now={NOW} keyboard empty="None" />);
    await act(async () => {
      fireEvent.keyDown(window, { key: "d" });
    });
    expect(patchStatus).toHaveBeenCalledWith(2, "dismissed");
  });
});
