import { act, render, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PdfViewer, type PdfViewerHandle } from "../src";

// ---------------------------------------------------------------------------
// pdf.js mocks
// ---------------------------------------------------------------------------
//
// `scrollToRegion` exercises three boundaries we need to fake:
// 1. `pdfDocument.getPage(n)` — returns a `PDFPageProxy`-shaped object with
//    a `view` array in PDF user space. We hand back one whose `view` matches
//    A4 portrait so the coords math is predictable.
// 2. `pdfViewer.scrollPageIntoView({ pageNumber, destArray, ... })` — the
//    actual side effect under test. We capture call args verbatim.
// 3. `pdfViewer.getPageView(idx)` — used by `<HighlightOverlay />` to find
//    the page container and current viewport. The fake returns a div + a
//    viewport whose only obligation is to round-trip through the coord
//    helpers; we mock the relevant methods minimally.

// Captured `scrollPageIntoView` argument shape.
interface ViewerArgs {
  pageNumber: number;
  destArray?: unknown;
  allowNegativeOffset?: boolean;
}

interface FakeViewer {
  scrollCalls: ViewerArgs[];
}

// Tracks every fake `PDFViewer` we construct so individual tests can grab a
// reference without threading it through React state. `vi.hoisted` makes the
// reference available to the `vi.mock` factory below — both bodies run after
// the test module's imports settle but before user code executes.
const { viewerInstances } = vi.hoisted(() => {
  return { viewerInstances: [] as FakeViewer[] };
});

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 5,
      // Document-level `getPage` returns a `PDFPageProxy`-shaped object whose
      // only consulted field is `view` (PDF user-space bbox of the page).
      // A4 portrait matches the fake viewer's viewport so coords compose.
      getPage: async (n: number) => ({ view: [0, 0, 595, 842], _pageNumber: n }),
      destroy: vi.fn().mockResolvedValue(undefined),
    }),
    destroy: vi.fn().mockResolvedValue(undefined),
  })),
  GlobalWorkerOptions: { workerSrc: "" },
  AnnotationMode: { DISABLE: 0, ENABLE: 1, ENABLE_FORMS: 2 },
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
    scrollCalls: ViewerArgs[] = [];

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

    scrollPageIntoView(args: ViewerArgs) {
      this.scrollCalls.push(args);
    }

    private pageDivs = new Map<number, HTMLElement>();

    getPageView(idx: number) {
      // Return a minimal page view whose `div` is a real element (so
      // ReactDOM.createPortal can attach), and whose `viewport` has only
      // the methods coords.ts needs. The viewport math is not exercised
      // here — that's coords.test.ts's job.
      //
      // Cache the div per page so portals keep referencing the same node
      // across re-renders, and parent it under the viewer element so a
      // document-wide `querySelector(".pdfv-highlight")` can find the
      // overlay during assertions.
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
          // pdfjs flips Y in the default viewport — mirror that so the
          // overlay's `top` ends up positive instead of off-page.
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

describe("<PdfViewer /> — scrollToRegion", () => {
  beforeEach(() => {
    viewerInstances.length = 0;
    // Reset DOM so portal-rendered overlays from a previous test (which
    // attach to detached page-div subtrees referenced by the fake viewer)
    // do not leak into the current document tree. RTL's auto-cleanup
    // unmounts React trees but cannot reach divs the fake parented to the
    // pdfjs `.pdfViewer` host element.
    document.body.replaceChildren();
  });

  it("invokes pdfViewer.scrollPageIntoView with the bbox's PDF-space destArray", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0] as { scrollCalls: ViewerArgs[] } | undefined;
    if (!v) throw new Error("expected a viewer instance");

    // Drive the imperative call from outside React the way real consumers
    // would: a click handler or effect that holds the ref.
    act(() => ref.current?.scrollToRegion(3, [200, 400, 600, 800]));

    await waitFor(() => expect(v.scrollCalls.length).toBe(1));
    const call = v.scrollCalls[0];
    expect(call).toBeDefined();
    if (!call) throw new Error("call missing");
    expect(call.pageNumber).toBe(3);
    expect(call.allowNegativeOffset).toBe(false);
    // destArray must follow the `[null, { name: "XYZ" }, x, y, null]` shape
    // from § 3.5 of the design doc.
    const dest = call.destArray as unknown[];
    expect(dest[0]).toBeNull();
    expect(dest[1]).toEqual({ name: "XYZ" });
    expect(typeof dest[2]).toBe("number");
    expect(typeof dest[3]).toBe("number");
    expect(dest[4]).toBeNull();

    // Vertical anchor is the bbox vertical midpoint (y in [400, 800] → 600).
    // In PDF user space that's `842 - 600/1000 * 842`.
    expect(dest[3]).toBeCloseTo(842 - (600 / 1000) * 842, 3);
  });

  it("renders the overlay DOM after a successful scroll", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    act(() => ref.current?.scrollToRegion(2, [100, 100, 900, 900]));

    // The overlay is portal-rendered into the page container (a detached
    // element returned by `getPageView`), so it is NOT inside `container`.
    // We assert via document-wide query instead.
    await waitFor(() => {
      expect(document.querySelector(".pdfv-highlight")).not.toBeNull();
    });
    const overlay = document.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(overlay).not.toBeNull();
    expect(overlay?.getAttribute("data-pdfv-highlight-page")).toBe("2");
    // Sanity-check the placement style — exact values are coords.ts's
    // contract, validated elsewhere; here we just verify CSS was applied.
    expect(overlay?.style.left).toMatch(/px$/);
    expect(overlay?.style.top).toMatch(/px$/);
    expect(overlay?.style.width).toMatch(/px$/);
    expect(overlay?.style.height).toMatch(/px$/);
  });

  it("is a no-op when the viewer has not finished loading", () => {
    const ref = createRef<PdfViewerHandle>();
    // No URL → empty branch; scrollToRegion must not throw.
    render(<PdfViewer ref={ref} url={undefined} />);
    expect(() => act(() => ref.current?.scrollToRegion(1, [0, 0, 1000, 1000]))).not.toThrow();
    expect(viewerInstances.length).toBe(0);
  });

  it("throws synchronously on a malformed bbox", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    expect(() =>
      ref.current?.scrollToRegion(1, [0, 0, 5000, 5000] as unknown as [
        number,
        number,
        number,
        number,
      ]),
    ).toThrow();
  });
});
