import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// `vi.mock` factories are hoisted, so they cannot close over normal top-level
// values. `vi.hoisted` runs alongside the hoisted factories and exposes a
// shared container the test bodies can also reach. We declare the fake
// classes inline inside the factory so they have access to `viewerInstances`
// through closure once `vi.hoisted` resolves.
const { viewerInstances } = vi.hoisted(() => {
  return {
    viewerInstances: [] as Array<{
      container: HTMLDivElement;
      viewer: HTMLDivElement;
      eventBus: {
        on: (name: string, fn: (evt: unknown) => void) => void;
        off: (name: string, fn: (evt: unknown) => void) => void;
        dispatch: (name: string, payload: unknown) => void;
      };
      pagesCount: number;
      currentPageNumber: number;
      emitPagesLoaded: () => void;
    }>,
  };
});

vi.mock("pdfjs-dist", () => {
  return {
    getDocument: vi.fn(() => ({
      promise: Promise.resolve({
        numPages: 7,
        destroy: vi.fn().mockResolvedValue(undefined),
      }),
      destroy: vi.fn().mockResolvedValue(undefined),
    })),
    GlobalWorkerOptions: { workerSrc: "" },
    AnnotationMode: { DISABLE: 0, ENABLE: 1, ENABLE_FORMS: 2 },
    AnnotationEditorType: { DISABLE: -1, NONE: 0 },
    version: "5.7.284",
  };
});

vi.mock("pdfjs-dist/web/pdf_viewer.mjs", () => {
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
    pagesCount = 7;
    setDocument = vi.fn();
    cleanup = vi.fn();
    private _page = 1;

    constructor(opts: {
      container: HTMLDivElement;
      viewer: HTMLDivElement;
      eventBus: FakeEventBus;
    }) {
      this.container = opts.container;
      this.viewer = opts.viewer;
      this.eventBus = opts.eventBus;
      viewerInstances.push(this as unknown as (typeof viewerInstances)[number]);
    }

    get currentPageNumber(): number {
      return this._page;
    }
    set currentPageNumber(value: number) {
      this._page = value;
      this.eventBus.dispatch("pagechanging", { pageNumber: value });
    }

    emitPagesLoaded() {
      this.eventBus.dispatch("pagesloaded", {});
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfViewer } from "../src";

describe("<PdfViewer /> — uncontrolled page mode", () => {
  it("jumps to defaultPage on mount", async () => {
    viewerInstances.length = 0;

    render(<PdfViewer url="/sample.pdf" defaultPage={5} />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");
    await waitFor(() => expect(v.currentPageNumber).toBe(5));
  });

  it("ignores defaultPage changes after mount", async () => {
    viewerInstances.length = 0;
    const { rerender } = render(<PdfViewer url="/sample.pdf" defaultPage={3} />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");
    await waitFor(() => expect(v.currentPageNumber).toBe(3));

    // Changing `defaultPage` mid-session must be a no-op. The viewer should
    // continue reporting its current page, and the fake instance count should
    // not grow (no remount).
    rerender(<PdfViewer url="/sample.pdf" defaultPage={6} />);
    expect(v.currentPageNumber).toBe(3);
    expect(viewerInstances.length).toBe(1);
  });

  it("starts at page 1 when neither defaultPage nor currentPage is given", async () => {
    viewerInstances.length = 0;
    render(<PdfViewer url="/sample.pdf" />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");
    expect(v.currentPageNumber).toBe(1);
  });

  it("invokes onTotalPagesChange after pagesloaded fires", async () => {
    viewerInstances.length = 0;
    const onTotalPagesChange = vi.fn();
    render(<PdfViewer url="/sample.pdf" onTotalPagesChange={onTotalPagesChange} />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");
    v.emitPagesLoaded();
    await waitFor(() => expect(onTotalPagesChange).toHaveBeenCalledWith(7));
  });
});
