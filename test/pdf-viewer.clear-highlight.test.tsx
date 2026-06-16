import { act, render, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PdfViewer, type PdfViewerHandle } from "../src";

const { viewerInstances } = vi.hoisted(() => ({
  viewerInstances: [] as Array<{
    eventBus: {
      on: (name: string, fn: (evt: unknown) => void) => void;
      off: (name: string, fn: (evt: unknown) => void) => void;
      dispatch: (name: string, payload: unknown) => void;
    };
    pdfDocument: unknown;
    scrollCalls: number;
    scrollPageIntoView: (args: unknown) => void;
    getPageView: (idx: number) => unknown;
  }>,
}));

vi.mock("../src/lib/pdfjs", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 3,
      getPage: async (n: number) => ({ view: [0, 0, 595, 842], _pageNumber: n }),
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
      for (const fn of this.map.get(name) ?? []) fn(payload);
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
    pagesCount = 3;
    currentPageNumber = 1;
    pdfDocument: unknown = null;
    cleanup = vi.fn();
    setDocument = vi.fn(function (this: FakePDFViewer, doc: unknown) {
      this.pdfDocument = doc as never;
    });
    scrollCalls = 0;

    constructor(opts: {
      container: HTMLDivElement;
      viewer: HTMLDivElement;
      eventBus: FakeEventBus;
    }) {
      this.container = opts.container;
      this.viewer = opts.viewer;
      this.eventBus = opts.eventBus;
      viewerInstances.push(this as never);
    }

    scrollPageIntoView() {
      this.scrollCalls += 1;
    }

    private pageDivs = new Map<number, HTMLElement>();

    getPageView(idx: number) {
      const existing = this.pageDivs.get(idx);
      const div = existing ?? document.createElement("div");
      if (!existing) {
        div.className = "page";
        this.pageDivs.set(idx, div);
        this.viewer.appendChild(div);
      }
      const viewport = {
        viewBox: [0, 0, 595, 842],
        width: 595,
        height: 842,
        rotation: 0,
        scale: 1,
        convertToViewportRectangle: (r: number[]) => [
          r[0] ?? 0,
          842 - (r[1] ?? 0),
          r[2] ?? 0,
          842 - (r[3] ?? 0),
        ],
        convertToPdfPoint: (x: number, y: number) => [x, 842 - y],
      };
      return { div, viewport };
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

describe("<PdfViewer /> — clearHighlight", () => {
  beforeEach(() => {
    viewerInstances.length = 0;
    // Reset DOM so portal-rendered overlays from previous tests do not
    // linger in `document` (see scroll-to-region test for the full
    // rationale).
    document.body.replaceChildren();
  });

  it("removes the overlay DOM after clearHighlight is called", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    act(() => ref.current?.scrollToRegion(1, [0, 0, 1000, 1000]));
    await waitFor(() => expect(document.querySelector(".pdfv-highlight")).not.toBeNull());

    act(() => ref.current?.clearHighlight());
    // Overlay must be gone synchronously after the state update flushes.
    await waitFor(() => expect(document.querySelector(".pdfv-highlight")).toBeNull());
  });

  it("is safe to call before any highlight has been set", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    expect(() => act(() => ref.current?.clearHighlight())).not.toThrow();
    expect(document.querySelector(".pdfv-highlight")).toBeNull();
  });

  it("rapid scrollToRegion → scrollToRegion replaces (not duplicates) the overlay", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    act(() => ref.current?.scrollToRegion(1, [100, 100, 200, 200]));
    act(() => ref.current?.scrollToRegion(2, [300, 300, 400, 400]));
    act(() => ref.current?.scrollToRegion(3, [500, 500, 600, 600]));

    await waitFor(() => {
      const overlays = document.querySelectorAll(".pdfv-highlight");
      // Exactly one overlay survives — § 2 of the phase doc: multi-region
      // is out of scope, each scrollToRegion REPLACES the previous.
      expect(overlays.length).toBe(1);
      expect(overlays[0]?.getAttribute("data-pdfv-highlight-page")).toBe("3");
    });
  });
});
