// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { JobList } from "@/components/job-list";
import { fetchPreview, markSeen, patchStatus } from "@/lib/job-status-client";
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
  fetchPreview: vi.fn(),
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
  vi.mocked(fetchPreview).mockReset();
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

describe("JobList preview", () => {
  const preview = (id: number) => ({ id, excerpt: "Build UIs with React.", truncated: true, reasons: ["Strong React match"], redFlags: ["On-call"] });

  async function openPreview(jobs: JobListItem[], id: number, keyboard = false) {
    vi.mocked(fetchPreview).mockImplementation(async (n) => preview(n));
    render(<JobList jobs={jobs} now={NOW} keyboard={keyboard} empty="None" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: `Preview Job ${id}` }));
    });
    return screen.findByRole("dialog");
  }

  it("shows the fit notes and the start of the description without leaving the list", async () => {
    const dialog = await openPreview([job(1), { ...job(2), score: 82 }], 2);
    expect(dialog.textContent).toContain("Job 2");
    await screen.findByText("Strong React match");
    expect(screen.getByText("On-call")).toBeTruthy();
    expect(screen.getByText("Build UIs with React.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /full details/i }).getAttribute("href")).toBe("/jobs/2");
    expect(fetchPreview).toHaveBeenCalledWith(2, expect.any(AbortSignal));
  });

  it("marks a new job read when previewed", async () => {
    await openPreview([{ ...job(1), status: "new" }], 1);
    expect(markSeen).toHaveBeenCalledWith(1);
  });

  it("dismisses from the dialog and closes it", async () => {
    await openPreview([job(1), job(2)], 1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Dismiss Job 1" }));
    });
    expect(patchStatus).toHaveBeenCalledWith(1, "dismissed");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the list's shortcuts off while the dialog is open", async () => {
    await openPreview([job(1), job(2)], 1, true);
    await act(async () => {
      fireEvent.keyDown(window, { key: "d" });
    });
    expect(patchStatus).not.toHaveBeenCalled();
  });

  it("marks the posting closed from the More actions menu", async () => {
    await openPreview([job(1), job(2)], 1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole("menuitem", { name: "Mark posting closed" }));
    });
    expect(patchStatus).toHaveBeenCalledWith(1, "closed");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("offers no More actions menu for an applied job, which can't be closed", async () => {
    await openPreview([{ ...job(1), status: "applied", appliedAt: NOW }], 1);
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  });

  it("says so when the preview can't be loaded", async () => {
    render(<JobList jobs={[job(1)]} now={NOW} empty="None" />);
    vi.mocked(fetchPreview).mockResolvedValue(null);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Preview Job 1" }));
    });
    await screen.findByText(/couldn't load the preview/i);
  });
});
