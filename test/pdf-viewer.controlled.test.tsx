import { act, render, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

interface FakeViewer {
  container: HTMLDivElement;
  viewer: HTMLDivElement;
  eventBus: {
    on: (name: string, fn: (evt: unknown) => void) => void;
    off: (name: string, fn: (evt: unknown) => void) => void;
    dispatch: (name: string, payload: unknown) => void;
  };
  pagesCount: number;
  currentPageNumber: number;
  writes: number[];
  scrollUserTo: (page: number) => void;
}

const { viewerInstances } = vi.hoisted(() => {
  return { viewerInstances: [] as FakeViewer[] };
});

vi.mock("../src/lib/pdfjs", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 12,
      destroy: vi.fn().mockResolvedValue(undefined),
    }),
    destroy: vi.fn().mockResolvedValue(undefined),
  })),
  GlobalWorkerOptions: { workerSrc: "" },
  AnnotationMode: { DISABLE: 0, ENABLE: 1, ENABLE_FORMS: 2 },
  AnnotationEditorType: { DISABLE: -1, NONE: 0 },
  version: "5.7.284",
}));

vi.mock("../src/lib/pdfjs-viewer", () => {
  class FakeEventBus {
    private map = new Map<string, Set<(evt: unknown) => void>>();
    on(name: string, fn: (evt: unknown) => void) {
      if (!this.map.has(name)) this.map.set(name, new Set());
      this.map.get(name)?.add(fn);
    }
    off(name: string, fn: (evt: unknown) => void) {
      this.map.get(name)?.delete(fn);
    }
    dispatch(name: string, payload: unknown) {
      for (const fn of this.map.get(name) ?? []) {
        fn(payload);
      }
    }
  }
  class FakePDFLinkService {
    setViewer = vi.fn();
    setDocument = vi.fn();
  }
  class FakePDFViewer {
    container: HTMLDivElement;
    viewer: HTMLDivElement;
    eventBus: FakeEventBus;
    pagesCount = 12;
    setDocument = vi.fn();
    cleanup = vi.fn();
    writes: number[] = [];
    private _page = 1;

    constructor(opts: {
      container: HTMLDivElement;
      viewer: HTMLDivElement;
      eventBus: FakeEventBus;
    }) {
      this.container = opts.container;
      this.viewer = opts.viewer;
      this.eventBus = opts.eventBus;
      viewerInstances.push(this as unknown as FakeViewer);
    }

    get currentPageNumber(): number {
      return this._page;
    }
    set currentPageNumber(value: number) {
      this.writes.push(value);
      this._page = value;
      this.eventBus.dispatch("pagechanging", { pageNumber: value });
    }

    scrollUserTo(page: number) {
      this._page = page;
      this.eventBus.dispatch("pagechanging", { pageNumber: page });
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfViewer } from "../src";

describe("<PdfViewer /> — controlled page mode", () => {
  it("drives the viewer when currentPage prop changes", async () => {
    viewerInstances.length = 0;
    let setExternalPage: (n: number) => void = () => {};

    function Harness() {
      const [page, setPage] = useState(1);
      setExternalPage = setPage;
      return <PdfViewer url="/sample.pdf" currentPage={page} />;
    }

    render(<Harness />);
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");

    act(() => setExternalPage(4));
    await waitFor(() => expect(v.currentPageNumber).toBe(4));

    act(() => setExternalPage(8));
    await waitFor(() => expect(v.currentPageNumber).toBe(8));
  });

  it("fires onPageChange when the user scrolls", async () => {
    viewerInstances.length = 0;
    const onPageChange = vi.fn();
    render(<PdfViewer url="/sample.pdf" currentPage={1} onPageChange={onPageChange} />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");

    act(() => v.scrollUserTo(3));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it("does not death-spiral when parent state mirrors onPageChange", async () => {
    // Canonical scroll-sync harness: every onPageChange invocation writes back
    // to the same state that controls `currentPage`. If suppression failed,
    // the viewer's write would echo, parent would re-render with the same
    // value, effect would re-fire, viewer would re-write, ad infinitum.
    viewerInstances.length = 0;

    function ScrollSyncHarness() {
      const [page, setPage] = useState(1);
      return <PdfViewer url="/sample.pdf" currentPage={page} onPageChange={setPage} />;
    }

    render(<ScrollSyncHarness />);
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");

    // Initial mount writes page 1 (controlled-init). Capture baseline.
    const writesAfterInit = v.writes.length;

    // Simulate a sequence of user scrolls. Each scroll should produce one
    // setState (from onPageChange) and ZERO follow-up writes (because the
    // resulting prop value matches lastDispatched).
    act(() => v.scrollUserTo(2));
    act(() => v.scrollUserTo(5));
    act(() => v.scrollUserTo(9));

    // Allow React to flush all the queued setState's.
    await waitFor(() => expect(v.currentPageNumber).toBe(9));

    // After three user scrolls there must be NO additional writes coming back
    // from the controlled-page effect.
    expect(v.writes.length).toBe(writesAfterInit);
  });
});
