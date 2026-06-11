import { act, render, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PdfViewer, type PdfViewerHandle } from "../src";

interface PendingPage {
  resolve: (pdfPage: { view: number[]; _pageNumber: number }) => void;
}

interface FakeViewer {
  container: HTMLDivElement;
  pageViewMissing: boolean;
}

// Hoisted shared state — `vi.mock` factories run before module imports settle.
const { viewerInstances, pending } = vi.hoisted(() => ({
  viewerInstances: [] as FakeViewer[],
  pending: new Map<number, PendingPage>(),
}));

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 5,
      // Hand back a never-settling promise per page. Tests resolve them
      // explicitly via `pending.get(n).resolve(...)` to control the race.
      getPage: (n: number) =>
        new Promise<{ view: number[]; _pageNumber: number }>((resolve) => {
          pending.set(n, { resolve });
        }),
      destroy: vi.fn().mockResolvedValue(undefined),
    }),
    destroy: vi.fn().mockResolvedValue(undefined),
  })),
  GlobalWorkerOptions: { workerSrc: "" },
  AnnotationMode: { DISABLE: 0, ENABLE: 1, ENABLE_FORMS: 2 },
  AnnotationEditorType: { DISABLE: -1, NONE: 0 },
  version: "5.7.284",
}));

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
    pagesCount = 5;
    currentPageNumber = 1;
    setDocument = vi.fn(function (this: FakePDFViewer, doc: unknown) {
      this.pdfDocument = doc as never;
    });
    cleanup = vi.fn();
    pdfDocument: unknown = null;
    pageViewMissing = false;

    constructor(opts: {
      container: HTMLDivElement;
      viewer: HTMLDivElement;
      eventBus: FakeEventBus;
    }) {
      this.container = opts.container;
      this.viewer = opts.viewer;
      this.eventBus = opts.eventBus;
      let scrollTop = 0;
      Object.defineProperty(this.container, "scrollTop", {
        configurable: true,
        get: () => scrollTop,
        set: (next: number) => {
          scrollTop = next;
        },
      });
      Object.defineProperty(this.container, "clientHeight", {
        configurable: true,
        get: () => 600,
      });
      viewerInstances.push(this as never);
    }

    scrollPageIntoView() {}

    private pageDivs = new Map<number, HTMLElement>();

    getPageView(idx: number) {
      if (this.pageViewMissing) return undefined;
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

describe("<PdfViewer /> — scrollToRegion generation guard", () => {
  beforeEach(() => {
    viewerInstances.length = 0;
    pending.clear();
    document.body.replaceChildren();
  });

  it("clearHighlight prevents a late getPage resolution from resurrecting the highlight", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    act(() => ref.current?.scrollToRegion(3, [200, 400, 600, 800]));
    // getPage(3) is still pending — overlay shouldn't exist yet.
    expect(document.querySelector(".pdfv-highlight")).toBeNull();

    act(() => ref.current?.clearHighlight());

    // Now resolve the stale getPage call. It must bail without committing
    // the highlight.
    const slot = pending.get(3);
    expect(slot).toBeDefined();
    await act(async () => {
      slot?.resolve({ view: [0, 0, 595, 842], _pageNumber: 3 });
    });

    expect(document.querySelector(".pdfv-highlight")).toBeNull();
  });

  it("a newer scrollToRegion call wins when the older getPage resolves last", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    act(() => ref.current?.scrollToRegion(3, [100, 100, 200, 200]));
    act(() => ref.current?.scrollToRegion(5, [800, 800, 900, 900]));

    // Resolve the newer call first — highlight commits to page 5.
    await act(async () => {
      pending.get(5)?.resolve({ view: [0, 0, 595, 842], _pageNumber: 5 });
    });
    await waitFor(() => {
      expect(document.querySelector(".pdfv-highlight")).not.toBeNull();
    });
    expect(
      document.querySelector(".pdfv-highlight")?.getAttribute("data-pdfv-highlight-page"),
    ).toBe("5");

    // Resolve the older, superseded call. It must not overwrite the page-5
    // highlight.
    await act(async () => {
      pending.get(3)?.resolve({ view: [0, 0, 595, 842], _pageNumber: 3 });
    });
    expect(
      document.querySelector(".pdfv-highlight")?.getAttribute("data-pdfv-highlight-page"),
    ).toBe("5");
  });
});
