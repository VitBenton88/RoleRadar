// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTION_MS, UndoProvider, UndoToast, useUndo } from "@/components/undo-provider";

// One router for every call, as Next's is: a new object each render would make the undo actions look changed.
const router = vi.hoisted(() => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/job-status-client", () => ({
  restoreStatus: vi.fn(async () => "ok"),
  patchStatus: vi.fn(),
  markSeen: vi.fn(),
}));

/** Records one undoable change, as a list does after a save. */
function Saved() {
  const { push } = useUndo();
  useEffect(() => {
    push({ jobId: 1, title: "Dev", prev: { status: "new", appliedAt: null }, next: "applied", label: 'Marked "Dev" applied' });
  }, [push]);
  return null;
}

function renderToast() {
  render(
    <UndoProvider>
      <Saved />
      <UndoToast />
    </UndoProvider>,
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("UndoToast", () => {
  it("dismisses the Restored toast on time after Undo is pressed from the keyboard", async () => {
    renderToast();
    const button = screen.getByRole("button", { name: /Undo/ });
    // Focusing the toast pauses it; the button then disappears without a blur.
    act(() => button.focus());
    await act(async () => {
      fireEvent.click(button);
    });
    expect(screen.getByText('Restored "Dev"')).toBeTruthy();

    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByText('Restored "Dev"')).toBeNull();
  });

  it("stays up while focused, then goes once focus leaves", () => {
    renderToast();
    const button = screen.getByRole("button", { name: /Undo/ });
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(ACTION_MS * 2));
    expect(screen.getByText('Marked "Dev" applied')).toBeTruthy();

    act(() => button.blur());
    act(() => vi.advanceTimersByTime(ACTION_MS));
    expect(screen.queryByText('Marked "Dev" applied')).toBeNull();
  });
});

describe("UndoProvider", () => {
  it("doesn't re-render components that only use the actions when the toast changes", () => {
    let renders = 0;
    function ActionsOnly() {
      useUndo();
      renders++;
      return null;
    }
    render(
      <UndoProvider>
        <ActionsOnly />
        <Saved />
        <UndoToast />
      </UndoProvider>,
    );
    const afterMount = renders;
    expect(screen.getByText('Marked "Dev" applied')).toBeTruthy();
    act(() => vi.advanceTimersByTime(ACTION_MS));
    expect(screen.queryByText('Marked "Dev" applied')).toBeNull();
    expect(renders).toBe(afterMount);
  });
});
