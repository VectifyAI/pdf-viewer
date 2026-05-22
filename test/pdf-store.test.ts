import { describe, expect, it, vi } from "vitest";

import { createPdfStore, INITIAL_STATE } from "../src/context/pdf-store";

/**
 * Build a stub that quacks like the slice of `PDFViewer` the store reads
 * and writes. We track the registered event handlers so the test can
 * synthesise pdf.js events without spinning up a real viewer.
 */
function makeViewerStub(initial: {
  currentPageNumber?: number;
  pagesCount?: number;
  currentScale?: number;
  pagesRotation?: number;
}) {
  const listeners: Record<string, Array<(evt: unknown) => void>> = {};
  const viewer = {
    currentPageNumber: initial.currentPageNumber ?? 0,
    pagesCount: initial.pagesCount ?? 0,
    currentScale: initial.currentScale ?? 1,
    pagesRotation: initial.pagesRotation ?? 0,
    eventBus: {
      on(name: string, fn: (evt: unknown) => void) {
        let bucket = listeners[name];
        if (!bucket) {
          bucket = [];
          listeners[name] = bucket;
        }
        bucket.push(fn);
      },
      off(name: string, fn: (evt: unknown) => void) {
        const arr = listeners[name];
        if (!arr) return;
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
      },
    },
  };
  return {
    // biome-ignore lint/suspicious/noExplicitAny: test stub mimics PDFViewer's surface
    viewer: viewer as any,
    emit: (name: string, evt?: unknown) => {
      for (const fn of listeners[name] ?? []) fn(evt);
    },
  };
}

describe("createPdfStore", () => {
  it("starts at the initial state", () => {
    const store = createPdfStore();
    expect(store.getState()).toEqual(INITIAL_STATE);
  });

  it("setters are no-ops without an attached viewer", () => {
    const store = createPdfStore();
    store.setPage(5);
    store.setZoom(2);
    store.setRotation(90);
    expect(store.getState()).toEqual(INITIAL_STATE);
  });

  it("attachViewer mirrors viewer state and subscribes to events", () => {
    const store = createPdfStore();
    const { viewer, emit } = makeViewerStub({
      currentPageNumber: 3,
      pagesCount: 12,
      currentScale: 1.25,
      pagesRotation: 90,
    });
    store.attachViewer(viewer);
    expect(store.getState()).toMatchObject({
      currentPage: 3,
      totalPages: 12,
      zoom: 1.25,
      rotation: 90,
    });

    emit("pagechanging", { pageNumber: 7 });
    expect(store.getState().currentPage).toBe(7);

    emit("scalechanging", { scale: 1.75 });
    expect(store.getState().zoom).toBe(1.75);

    emit("rotationchanging", { pagesRotation: 180 });
    expect(store.getState().rotation).toBe(180);

    viewer.pagesCount = 20;
    emit("pagesloaded");
    expect(store.getState().totalPages).toBe(20);
  });

  it("setters write back to the live viewer", () => {
    const store = createPdfStore();
    const { viewer } = makeViewerStub({ pagesCount: 10 });
    store.attachViewer(viewer);
    store.setPage(4);
    expect(viewer.currentPageNumber).toBe(4);
    store.setZoom(1.5);
    expect(viewer.currentScale).toBe(1.5);
    store.setRotation(270);
    expect(viewer.pagesRotation).toBe(270);
  });

  it("ignores out-of-range pages and invalid zoom/rotation", () => {
    const store = createPdfStore();
    const { viewer } = makeViewerStub({ pagesCount: 5 });
    store.attachViewer(viewer);
    const before = { ...viewer };
    store.setPage(0);
    store.setPage(99);
    store.setZoom(0);
    store.setZoom(Number.NaN);
    // 45 is not in {0,90,180,270}
    store.setRotation(45 as 0);
    expect(viewer.currentPageNumber).toBe(before.currentPageNumber);
    expect(viewer.currentScale).toBe(before.currentScale);
    expect(viewer.pagesRotation).toBe(before.pagesRotation);
  });

  it("notifies subscribers only when a field actually changed", () => {
    const store = createPdfStore();
    const { viewer, emit } = makeViewerStub({ currentPageNumber: 2, currentScale: 1 });
    store.attachViewer(viewer);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    // Same-value emit → no notification.
    emit("pagechanging", { pageNumber: 2 });
    expect(listener).not.toHaveBeenCalled();

    // Different-value emit → exactly one notification.
    emit("pagechanging", { pageNumber: 5 });
    expect(listener).toHaveBeenCalledTimes(1);

    // Selector-style: a scale change must NOT have already fired the page
    // listener (proven above), and now fires it (any state notification
    // wakes every subscriber — selector-level filtering is the consumer's
    // job, via useSyncExternalStore's bailout).
    emit("scalechanging", { scale: 1.5 });
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    emit("pagechanging", { pageNumber: 9 });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("detachViewer stops further updates and resets viewer fields", () => {
    const store = createPdfStore();
    const { viewer, emit } = makeViewerStub({
      currentPageNumber: 2,
      pagesCount: 5,
      currentScale: 1.5,
      pagesRotation: 90,
    });
    store.attachViewer(viewer);
    store.detachViewer();
    expect(store.getState()).toMatchObject({
      currentPage: 0,
      totalPages: 0,
      zoom: 1,
      rotation: 0,
    });
    // Post-detach events are no longer routed.
    emit("pagechanging", { pageNumber: 7 });
    expect(store.getState().currentPage).toBe(0);
  });

  it("setIsLoading flips the flag and notifies", () => {
    const store = createPdfStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.setIsLoading(false);
    expect(store.getState().isLoading).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    // Same value → no notification.
    store.setIsLoading(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
