// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveUpdates } from "@/components/live-updates";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

/** Stands in for EventSource: records every connection so a test can fail it. */
class FakeSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static all: FakeSource[] = [];
  readyState = FakeSource.CONNECTING;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((e: MessageEvent<string>) => void) | null = null;
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  close() {
    this.readyState = FakeSource.CLOSED;
  }
  /** The browser gave up for good, as after an error response. */
  fail() {
    this.readyState = FakeSource.CLOSED;
    this.onerror?.();
  }
}

beforeEach(() => {
  FakeSource.all = [];
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeSource);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("LiveUpdates", () => {
  it("reconnects after the browser gives up, backing off", () => {
    render(<LiveUpdates />);
    expect(FakeSource.all).toHaveLength(1);

    act(() => FakeSource.all[0].fail());
    act(() => vi.advanceTimersByTime(999));
    expect(FakeSource.all).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeSource.all).toHaveLength(2);

    // A second failure in a row waits twice as long.
    act(() => FakeSource.all[1].fail());
    act(() => vi.advanceTimersByTime(1999));
    expect(FakeSource.all).toHaveLength(2);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeSource.all).toHaveLength(3);
  });

  it("starts the backoff over once a connection opens", () => {
    render(<LiveUpdates />);
    act(() => FakeSource.all[0].fail());
    act(() => vi.advanceTimersByTime(1000));
    act(() => FakeSource.all[1].onopen?.());
    act(() => FakeSource.all[1].fail());
    act(() => vi.advanceTimersByTime(1000));
    expect(FakeSource.all).toHaveLength(3);
  });

  it("leaves a dropped connection to the browser's own retry", () => {
    render(<LiveUpdates />);
    // Still CONNECTING: the browser is retrying by itself.
    act(() => FakeSource.all[0].onerror?.());
    act(() => vi.advanceTimersByTime(60_000));
    expect(FakeSource.all).toHaveLength(1);
  });

  it("doesn't reconnect after unmounting", () => {
    const { unmount } = render(<LiveUpdates />);
    act(() => FakeSource.all[0].fail());
    unmount();
    act(() => vi.advanceTimersByTime(60_000));
    expect(FakeSource.all).toHaveLength(1);
  });
});
