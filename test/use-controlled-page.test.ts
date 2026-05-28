import { act, renderHook } from "@testing-library/react";
import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useControlledPage } from "../src/hooks/use-controlled-page";

// ---------------------------------------------------------------------------
// Fake EventBus + PDFViewer
// ---------------------------------------------------------------------------
//
// We need to exercise the dispatch <-> command feedback path without booting
// pdf.js. The fakes below implement just enough surface for the hook to do its
// job: an EventBus with on/off/dispatch, plus a settable `currentPageNumber`
// that re-emits `pagechanging` (mirroring pdf.js's real behavior — which is
// the trigger for the loop-back risk we are testing).

type Listener = (evt: unknown) => void;

class FakeEventBus {
  private listeners = new Map<string, Set<Listener>>();

  on(name: string, listener: Listener): void {
    if (!this.listeners.has(name)) {
      this.listeners.set(name, new Set());
    }
    this.listeners.get(name)?.add(listener);
  }

  off(name: string, listener: Listener): void {
    this.listeners.get(name)?.delete(listener);
  }

  dispatch(name: string, payload: unknown): void {
    const set = this.listeners.get(name);
    if (!set) {
      return;
    }
    for (const l of set) {
      l(payload);
    }
  }

  listenerCount(name: string): number {
    return this.listeners.get(name)?.size ?? 0;
  }
}

class FakePdfViewer {
  eventBus = new FakeEventBus();
  pagesCount = 10;
  private _currentPageNumber = 1;
  setCount = 0;

  get currentPageNumber(): number {
    return this._currentPageNumber;
  }

  set currentPageNumber(value: number) {
    this.setCount += 1;
    // Mirror pdf.js: even setting to the same value can echo a pagechanging
    // event. We intentionally re-dispatch on every write so the test catches
    // a non-suppressing implementation.
    this._currentPageNumber = value;
    this.eventBus.dispatch("pagechanging", { pageNumber: value });
  }

  // Manually simulate a user scroll without going through the setter — bypasses
  // the `setCount` bump so tests can distinguish "viewer commanded a write"
  // from "user scrolled".
  simulateUserScrollTo(page: number): void {
    this._currentPageNumber = page;
    this.eventBus.dispatch("pagechanging", { pageNumber: page });
  }

  simulatePagesLoaded(): void {
    this.eventBus.dispatch("pagesloaded", {});
  }
}

// Cast helper — the hook signature wants a real PDFViewer; we substitute the
// fake at the type boundary only. Re-typed locally so each test reads `viewer`
// (the FakePdfViewer with its bookkeeping) directly without `as any` noise.
function asPdfViewer(fake: FakePdfViewer | null): PDFViewer | null {
  return fake as unknown as PDFViewer | null;
}

describe("useControlledPage", () => {
  let viewer: FakePdfViewer;

  beforeEach(() => {
    viewer = new FakePdfViewer();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 0 from getCurrentPage / getTotalPages when viewer is null", () => {
    const { result } = renderHook(() => useControlledPage({ pdfViewer: null }));
    expect(result.current.getCurrentPage()).toBe(0);
    expect(result.current.getTotalPages()).toBe(0);
  });

  it("applies defaultPage exactly once on the first viewer instance", () => {
    const { rerender } = renderHook(
      ({ pdfViewer }: { pdfViewer: FakePdfViewer | null }) =>
        useControlledPage({ pdfViewer: asPdfViewer(pdfViewer), defaultPage: 5 }),
      { initialProps: { pdfViewer: null as FakePdfViewer | null } },
    );

    // No viewer yet — nothing should have happened.
    expect(viewer.setCount).toBe(0);

    // Viewer arrives.
    rerender({ pdfViewer: viewer });
    expect(viewer.currentPageNumber).toBe(5);
    expect(viewer.setCount).toBe(1);

    // Re-renders without prop changes must not re-apply.
    rerender({ pdfViewer: viewer });
    expect(viewer.setCount).toBe(1);
  });

  it("ignores defaultPage when currentPage is also provided", () => {
    const { rerender } = renderHook(
      ({ pdfViewer }: { pdfViewer: FakePdfViewer | null }) =>
        useControlledPage({
          pdfViewer: asPdfViewer(pdfViewer),
          defaultPage: 5,
          currentPage: 3,
        }),
      { initialProps: { pdfViewer: null as FakePdfViewer | null } },
    );

    rerender({ pdfViewer: viewer });
    // The controlled-page effect drives `currentPage`; defaultPage is shadowed.
    expect(viewer.currentPageNumber).toBe(3);
    // Exactly one write — for currentPage=3.
    expect(viewer.setCount).toBe(1);
  });

  it("syncs viewer when currentPage prop changes", () => {
    const onPageChange = vi.fn();
    const { rerender } = renderHook(
      ({ currentPage }: { currentPage: number }) =>
        useControlledPage({
          pdfViewer: asPdfViewer(viewer),
          currentPage,
          onPageChange,
        }),
      { initialProps: { currentPage: 1 } },
    );

    rerender({ currentPage: 4 });
    expect(viewer.currentPageNumber).toBe(4);

    rerender({ currentPage: 7 });
    expect(viewer.currentPageNumber).toBe(7);

    // The viewer's own `currentPageNumber` setter re-dispatches `pagechanging`
    // synchronously, so onPageChange fires for each transition.
    expect(onPageChange).toHaveBeenCalledWith(4);
    expect(onPageChange).toHaveBeenCalledWith(7);
  });

  it("propagates viewer-originated pagechanging to onPageChange", () => {
    const onPageChange = vi.fn();
    renderHook(() => useControlledPage({ pdfViewer: asPdfViewer(viewer), onPageChange }));

    act(() => {
      viewer.simulateUserScrollTo(3);
    });

    expect(onPageChange).toHaveBeenCalledTimes(1);
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it("suppresses the feedback loop: a viewer-originated change does not re-issue a write", () => {
    // The canonical death-spiral scenario:
    //   user scrolls → dispatch(N) → onPageChange(N) → parent setState
    //   → currentPage prop = N → effect commands viewer.currentPageNumber = N
    //   → viewer dispatches pagechanging(N) → onPageChange(N) → … (infinite)
    //
    // With lastDispatched suppression, the prop-driven effect must short-circuit
    // because the incoming `currentPage` equals what the viewer just emitted.
    const onPageChange = vi.fn();
    const { rerender } = renderHook(
      ({ currentPage }: { currentPage: number }) =>
        useControlledPage({
          pdfViewer: asPdfViewer(viewer),
          currentPage,
          onPageChange,
        }),
      { initialProps: { currentPage: 1 } },
    );

    // Simulate the user scrolling to page 5; the parent will get
    // onPageChange(5) and will set its state to 5, then re-render us with
    // currentPage=5. That second render must be a no-op for the viewer.
    const setCountBefore = viewer.setCount;
    act(() => {
      viewer.simulateUserScrollTo(5);
    });
    expect(onPageChange).toHaveBeenCalledWith(5);

    rerender({ currentPage: 5 });
    expect(viewer.setCount).toBe(setCountBefore); // No new write issued.
  });

  it("the round-trip counter: N prop changes produce exactly N viewer writes", () => {
    // Stress test the suppression logic. We perform a chain of 10 prop changes,
    // each different. The viewer's setter echoes pagechanging which would, in
    // a buggy implementation, immediately call onPageChange → setState → another
    // effect run → another write → ... For each prop change we should observe
    // exactly one viewer write.
    const onPageChange = vi.fn();
    const { rerender } = renderHook(
      ({ currentPage }: { currentPage: number }) =>
        useControlledPage({
          pdfViewer: asPdfViewer(viewer),
          currentPage,
          onPageChange,
        }),
      { initialProps: { currentPage: 1 } },
    );

    const setCountStart = viewer.setCount;
    for (let i = 2; i <= 10; i += 1) {
      rerender({ currentPage: i });
    }
    // 9 distinct page changes (2..10), each must command the viewer exactly
    // once. If the loop had survived we'd see 2N or more.
    expect(viewer.setCount - setCountStart).toBe(9);
    expect(viewer.currentPageNumber).toBe(10);
  });

  it("imperative goToPage commands the viewer and updates lastDispatched", () => {
    const onPageChange = vi.fn();
    const { result, rerender } = renderHook(
      ({ currentPage }: { currentPage: number }) =>
        useControlledPage({
          pdfViewer: asPdfViewer(viewer),
          currentPage,
          onPageChange,
        }),
      { initialProps: { currentPage: 1 } },
    );

    act(() => {
      result.current.goToPage(6);
    });

    expect(viewer.currentPageNumber).toBe(6);
    expect(onPageChange).toHaveBeenCalledWith(6);

    // Now the parent (a hypothetical mixed-mode consumer) syncs its state to
    // 6 and re-renders. Because lastDispatched is already 6, the effect must
    // NOT command the viewer again.
    const setCountBefore = viewer.setCount;
    rerender({ currentPage: 6 });
    expect(viewer.setCount).toBe(setCountBefore);
  });

  it("ignores non-integer pages from goToPage / currentPage so pdf.js never gets a fractional write", () => {
    const { result, rerender } = renderHook(
      ({ currentPage }: { currentPage: number | undefined }) =>
        useControlledPage({
          pdfViewer: asPdfViewer(viewer),
          currentPage,
        }),
      { initialProps: { currentPage: undefined as number | undefined } },
    );
    const setCountBefore = viewer.setCount;

    act(() => result.current.goToPage(1.5));
    act(() => result.current.goToPage(Number.POSITIVE_INFINITY));
    act(() => result.current.goToPage(Number.NaN));
    rerender({ currentPage: 2.5 });

    expect(viewer.setCount).toBe(setCountBefore);
  });

  it("queues goToPage requests issued before the viewer is ready", () => {
    const { result, rerender } = renderHook(
      ({ pdfViewer }: { pdfViewer: FakePdfViewer | null }) =>
        useControlledPage({ pdfViewer: asPdfViewer(pdfViewer) }),
      { initialProps: { pdfViewer: null as FakePdfViewer | null } },
    );

    act(() => {
      result.current.goToPage(8);
    });

    // No viewer — nothing to command. The setCount on our fresh fake is 0.
    expect(viewer.setCount).toBe(0);

    rerender({ pdfViewer: viewer });
    expect(viewer.currentPageNumber).toBe(8);
    expect(viewer.setCount).toBe(1);
  });

  it("fires onTotalPagesChange when the viewer dispatches pagesloaded", () => {
    const onTotalPagesChange = vi.fn();
    renderHook(() =>
      useControlledPage({
        pdfViewer: asPdfViewer(viewer),
        onTotalPagesChange,
      }),
    );

    act(() => {
      viewer.simulatePagesLoaded();
    });

    expect(onTotalPagesChange).toHaveBeenCalledTimes(1);
    expect(onTotalPagesChange).toHaveBeenCalledWith(10);
  });

  it("getCurrentPage / getTotalPages read live from the viewer", () => {
    const { result } = renderHook(() => useControlledPage({ pdfViewer: asPdfViewer(viewer) }));
    expect(result.current.getCurrentPage()).toBe(1);
    expect(result.current.getTotalPages()).toBe(10);

    act(() => {
      viewer.simulateUserScrollTo(7);
    });
    expect(result.current.getCurrentPage()).toBe(7);
  });

  it("unsubscribes listeners on unmount (no leaks)", () => {
    const onPageChange = vi.fn();
    const { unmount } = renderHook(() =>
      useControlledPage({ pdfViewer: asPdfViewer(viewer), onPageChange }),
    );

    expect(viewer.eventBus.listenerCount("pagechanging")).toBe(1);
    expect(viewer.eventBus.listenerCount("pagesloaded")).toBe(1);

    unmount();
    expect(viewer.eventBus.listenerCount("pagechanging")).toBe(0);
    expect(viewer.eventBus.listenerCount("pagesloaded")).toBe(0);
  });

  it("uses latest callback closure without re-subscribing", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      ({ cb }: { cb: (p: number) => void }) =>
        useControlledPage({ pdfViewer: asPdfViewer(viewer), onPageChange: cb }),
      { initialProps: { cb: first } },
    );

    expect(viewer.eventBus.listenerCount("pagechanging")).toBe(1);

    rerender({ cb: second });
    expect(viewer.eventBus.listenerCount("pagechanging")).toBe(1);

    act(() => {
      viewer.simulateUserScrollTo(2);
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(2);
  });
});
