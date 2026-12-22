import { act, render } from "@testing-library/react";
import type { PageViewport } from "pdfjs-dist";
import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HighlightOverlay } from "../src/components/highlight-overlay";

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------
//
// We bypass the full `<PdfViewer />` mount here and exercise the overlay in
// isolation. The contract: given a (page, bbox) and a viewer whose
// `getPageView` returns a `div` + `viewport`, the overlay portals a
// `.pdfv-highlight` element into the viewer's **outer container** (the
// stable host React owns), with absolute pixel placement computed from the
// viewport and the page div's offset within that container.
//
// The container is appended to `document.body` so jsdom can resolve a
// portal target; the page div is appended to the container so any future
// geometry-aware assertions can resolve `getBoundingClientRect`-derived
// offsets. Queries go through `viewer.container.querySelector(...)` rather
// than walking the document tree, keeping the suite scoped per test.

interface FakeEventBus {
  listeners: Map<string, Set<(evt: unknown) => void>>;
  on: (name: string, fn: (evt: unknown) => void) => void;
  off: (name: string, fn: (evt: unknown) => void) => void;
  dispatch: (name: string, payload: unknown) => void;
}

function makeEventBus(): FakeEventBus {
  const listeners = new Map<string, Set<(evt: unknown) => void>>();
  return {
    listeners,
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)?.add(fn);
    },
    off(name, fn) {
      listeners.get(name)?.delete(fn);
    },
    dispatch(name, payload) {
      for (const fn of listeners.get(name) ?? []) fn(payload);
    },
  };
}

interface FakeViewerOptions {
  pageDiv?: HTMLElement;
  viewport: PageViewport;
  /**
   * Optional stable outer container. Mirrors the `.pdfv-container` element
   * `PdfCanvasHost` mounts in production — the same DOM node pdf.js stores
   * on `pdfViewer.container`. Default: create + append to document.body so
   * the portal target is reachable.
   */
  container?: HTMLElement;
}

function makeViewer({ pageDiv, viewport, container }: FakeViewerOptions) {
  const eventBus = makeEventBus();
  const containerEl =
    container ??
    (() => {
      const el = document.createElement("div");
      el.className = "pdfv-container";
      document.body.appendChild(el);
      return el;
    })();
  const div = pageDiv ?? document.createElement("div");
  div.className = "page";
  if (!div.parentElement) {
    // Mount the page div inside the container so the runtime DOM mirrors
    // pdf.js's hierarchy. Geometry assertions don't depend on this in jsdom
    // (getBoundingClientRect is zero-on-zero), but the structure is correct
    // and the regression test below relies on a real parent->child link.
    containerEl.appendChild(div);
  }
  const getPageView = vi.fn(() => ({ div, viewport }));
  return {
    eventBus,
    getPageView,
    container: containerEl,
    pageDiv: div,
  } as unknown as PDFViewer & {
    eventBus: FakeEventBus;
    getPageView: ReturnType<typeof vi.fn>;
    container: HTMLElement;
    pageDiv: HTMLElement;
  };
}

function makeIdentityViewport(): PageViewport {
  // A trivial viewport that maps PDF coordinates 1:1 to viewport pixels with
  // Y flipped (so top-left bbox 0,0 lands at viewport top). This makes the
  // expected geometry trivially predictable in this file — coords.test.ts
  // exercises the real rotation × scale matrix.
  const viewBox: [number, number, number, number] = [0, 0, 1000, 1000];
  const transform = (x: number, y: number): [number, number] => [x, 1000 - y];
  return {
    viewBox,
    userUnit: 1,
    scale: 1,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
    width: 1000,
    height: 1000,
    transform: [1, 0, 0, -1, 0, 1000],
    convertToViewportPoint: (x: number, y: number) => transform(x, y),
    convertToViewportRectangle: (r: number[]) => {
      const tl = transform(r[0] ?? 0, r[1] ?? 0);
      const br = transform(r[2] ?? 0, r[3] ?? 0);
      return [tl[0], tl[1], br[0], br[1]];
    },
    convertToPdfPoint: (x: number, y: number) => [x, 1000 - y],
  } as unknown as PageViewport;
}

describe("<HighlightOverlay />", () => {
  afterEach(() => {
    // Each `makeViewer` attaches a fresh container to document.body; clear
    // it between tests so portal-rendered overlays from a prior test cannot
    // bleed into the next document-wide query.
    document.body.replaceChildren();
  });

  it("renders an absolutely positioned overlay inside the viewer container", () => {
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    render(<HighlightOverlay pdfViewer={viewer} page={1} bbox={[100, 200, 300, 400]} />);

    const overlay = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(overlay).not.toBeNull();
    // The overlay's parent is the stable outer container, not the page div
    // — that's the whole point of Method A: pdf.js wipes per-page children
    // on rotation/zoom, so the overlay must live one level up.
    expect(overlay?.parentElement).toBe(viewer.container);
    // The bbox [100,200,300,400] on a 1000×1000 viewBox with identity
    // viewport (Y flipped) becomes:
    //   top-left  PDF (100, 800)  → viewport (100, 200)
    //   bot-right PDF (300, 600)  → viewport (300, 400)
    // → left=100, top=200, width=200, height=200.
    expect(overlay?.style.left).toBe("100px");
    expect(overlay?.style.top).toBe("200px");
    expect(overlay?.style.width).toBe("200px");
    expect(overlay?.style.height).toBe("200px");
  });

  it("starts inside the page's border", () => {
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    // jsdom has no layout, so the border pdf.js gives a page is given here.
    Object.defineProperties(viewer.pageDiv, {
      clientLeft: { value: 9 },
      clientTop: { value: 9 },
    });
    render(<HighlightOverlay pdfViewer={viewer} page={1} bbox={[100, 200, 300, 400]} />);
    const overlay = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(overlay?.style.left).toBe("109px");
    expect(overlay?.style.top).toBe("209px");
    expect(overlay?.style.width).toBe("200px");
  });

  it("follows its page when the container is resized at the same scale", () => {
    const resized: Array<() => void> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    try {
      const viewer = makeViewer({ viewport: makeIdentityViewport() });
      render(<HighlightOverlay pdfViewer={viewer} page={1} bbox={[100, 200, 300, 400]} />);
      viewer.pageDiv.getBoundingClientRect = () => new DOMRect(50, 0, 1000, 1000);
      act(() => {
        for (const callback of resized) callback();
      });
      const overlay = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
      expect(overlay?.style.left).toBe("150px");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("tags the overlay with data-pdfv-highlight-page", () => {
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    render(<HighlightOverlay pdfViewer={viewer} page={7} bbox={[0, 0, 1000, 1000]} />);
    const overlay = viewer.container.querySelector(".pdfv-highlight");
    expect(overlay?.getAttribute("data-pdfv-highlight-page")).toBe("7");
  });

  it("re-renders when the viewer dispatches scalechanging", () => {
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    render(<HighlightOverlay pdfViewer={viewer} page={1} bbox={[0, 0, 500, 500]} />);
    const initial = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(initial?.style.width).toBe("500px");

    // Swap the viewport for a 2× scaled one (twice the px per PDF unit). The
    // overlay must pick up the new viewport on the next `scalechanging`
    // event without remounting. `act` is required because the eventBus is
    // synchronous but React batching defers the setState flush.
    const transform = (x: number, y: number): [number, number] => [x * 2, (1000 - y) * 2];
    const scaledViewport = {
      viewBox: [0, 0, 1000, 1000],
      width: 2000,
      height: 2000,
      rotation: 0,
      scale: 2,
      transform: [2, 0, 0, -2, 0, 2000],
      convertToViewportRectangle: (r: number[]) => {
        const tl = transform(r[0] ?? 0, r[1] ?? 0);
        const br = transform(r[2] ?? 0, r[3] ?? 0);
        return [tl[0], tl[1], br[0], br[1]];
      },
      convertToPdfPoint: (x: number, y: number) => [x / 2, 1000 - y / 2],
    } as unknown as PageViewport;
    viewer.getPageView.mockReturnValue({ div: viewer.pageDiv, viewport: scaledViewport });
    act(() => viewer.eventBus.dispatch("scalechanging", { scale: 2 }));

    const refreshed = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(refreshed?.style.width).toBe("1000px");
    expect(refreshed?.style.height).toBe("1000px");
  });

  it("re-renders when the viewer dispatches rotationchanging", () => {
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    render(<HighlightOverlay pdfViewer={viewer} page={1} bbox={[0, 0, 1000, 1000]} />);

    const rotatedTransform = (x: number, y: number): [number, number] => [y, x];
    const rotatedViewport = {
      viewBox: [0, 0, 1000, 1000],
      width: 1000,
      height: 1000,
      rotation: 90,
      scale: 1,
      transform: [0, 1, 1, 0, 0, 0],
      convertToViewportRectangle: (r: number[]) => {
        const tl = rotatedTransform(r[0] ?? 0, r[1] ?? 0);
        const br = rotatedTransform(r[2] ?? 0, r[3] ?? 0);
        return [tl[0], tl[1], br[0], br[1]];
      },
      convertToPdfPoint: (x: number, y: number) => [y, x],
    } as unknown as PageViewport;
    viewer.getPageView.mockReturnValue({ div: viewer.pageDiv, viewport: rotatedViewport });
    act(() => viewer.eventBus.dispatch("rotationchanging", { pagesRotation: 90 }));

    const overlay = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
    // For bbox [0,0,1000,1000] the full-page rect still covers 1000×1000
    // post-rotation, just with corners shuffled — the min/max normalization
    // in coords.ts collapses that back into a canonical rect.
    expect(overlay?.style.width).toBe("1000px");
    expect(overlay?.style.height).toBe("1000px");
  });

  it("re-renders when the viewer dispatches pagerendered for the active page", () => {
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    render(<HighlightOverlay pdfViewer={viewer} page={2} bbox={[100, 100, 200, 200]} />);
    // Fresh `pagerendered` fires after pdfjs swaps in a new `.div`. Confirm
    // the overlay re-queries `getPageView` so it follows the swap.
    const initialCalls = viewer.getPageView.mock.calls.length;
    act(() => viewer.eventBus.dispatch("pagerendered", { pageNumber: 2 }));
    expect(viewer.getPageView.mock.calls.length).toBeGreaterThan(initialCalls);
  });

  it("ignores pagerendered for unrelated pages", () => {
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    render(<HighlightOverlay pdfViewer={viewer} page={3} bbox={[100, 100, 200, 200]} />);
    const initialCalls = viewer.getPageView.mock.calls.length;
    act(() => viewer.eventBus.dispatch("pagerendered", { pageNumber: 7 }));
    expect(viewer.getPageView.mock.calls.length).toBe(initialCalls);
  });

  it("renders nothing when the viewer has no PDFPageView for the page", () => {
    const eventBus = makeEventBus();
    const getPageView = vi.fn(() => undefined);
    const viewer = { eventBus, getPageView } as unknown as PDFViewer;
    const { container } = render(
      <HighlightOverlay pdfViewer={viewer} page={1} bbox={[100, 100, 200, 200]} />,
    );
    expect(container.querySelector(".pdfv-highlight")).toBeNull();
  });

  it("renders nothing when pdfViewer is null", () => {
    const { container } = render(
      <HighlightOverlay pdfViewer={null} page={1} bbox={[100, 100, 200, 200]} />,
    );
    expect(container.querySelector(".pdfv-highlight")).toBeNull();
  });

  // ---------------------------------------------------------------------------
  // Regression: rotation / zoom must not drop the overlay
  // ---------------------------------------------------------------------------
  //
  // pdf.js's `PDFPageView.update({ rotation, scale })` calls `reset()` which
  // iterates every child of the page `.div` and `node.remove()`s anything
  // that isn't in its whitelist (canvasWrapper, textLayer, annotationLayer,
  // annotationEditorLayer, xfaLayer). The Phase 3 P3 acceptance bug was that
  // we portalled the overlay into the page div — pdf.js would wipe it on the
  // first rotation or zoom and React would never re-attach it.
  //
  // We fixed this by portalling to the stable outer container
  // (`pdfViewer.container`). The two tests below pin that contract: even if
  // pdfjs (a) sweeps the page div's children, or (b) reattaches the page div
  // to a different parent, the overlay survives because it lives one level up.

  it("survives a pdf.js page-div sweep on rotation (Phase 3 regression)", () => {
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    // Seed the page div with the same per-render layers pdfjs creates: a
    // canvasWrapper, textLayer, and annotationLayer. These mirror what
    // `PDFPageView.reset({ keepCanvasWrapper: true, ... })` would whitelist
    // and helps make the "sweep" loop authentic — it walks NodeList
    // backwards exactly like pdfjs does.
    for (const className of ["canvasWrapper", "textLayer", "annotationLayer"]) {
      const layer = document.createElement("div");
      layer.className = className;
      viewer.pageDiv.appendChild(layer);
    }
    const childCountBefore = viewer.pageDiv.children.length;
    expect(childCountBefore).toBe(3);

    render(<HighlightOverlay pdfViewer={viewer} page={1} bbox={[100, 100, 200, 200]} />);

    // Sanity-check the overlay is anchored to the outer container, NOT to
    // the page div (the Phase 3 contract: overlay lives one level up).
    const before = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(before).not.toBeNull();
    expect(before?.parentElement).toBe(viewer.container);
    expect(viewer.pageDiv.querySelector(".pdfv-highlight")).toBeNull();

    // Simulate exactly what `PDFPageView.reset()` does on rotation: walk the
    // page div's children backwards and call `node.remove()` on each. If the
    // overlay had been portalled into the page div, this loop would have
    // ripped it out — and that's the bug we're guarding against.
    const pageChildren = Array.from(viewer.pageDiv.childNodes);
    for (let i = pageChildren.length - 1; i >= 0; i--) {
      pageChildren[i]?.remove();
    }

    // Now fire the rotation event. The overlay snapshot refreshes (the
    // viewport is swapped to a 90° one), but crucially the overlay DOM is
    // still attached to the container.
    const rotatedTransform = (x: number, y: number): [number, number] => [y, x];
    const rotatedViewport = {
      viewBox: [0, 0, 1000, 1000],
      width: 1000,
      height: 1000,
      rotation: 90,
      scale: 1,
      transform: [0, 1, 1, 0, 0, 0],
      convertToViewportRectangle: (r: number[]) => {
        const tl = rotatedTransform(r[0] ?? 0, r[1] ?? 0);
        const br = rotatedTransform(r[2] ?? 0, r[3] ?? 0);
        return [tl[0], tl[1], br[0], br[1]];
      },
      convertToPdfPoint: (x: number, y: number) => [y, x],
    } as unknown as PageViewport;
    viewer.getPageView.mockReturnValue({ div: viewer.pageDiv, viewport: rotatedViewport });
    act(() => viewer.eventBus.dispatch("rotationchanging", { pagesRotation: 90 }));

    const after = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(after).not.toBeNull();
    expect(after?.parentElement).toBe(viewer.container);
    // And the page div is genuinely empty post-sweep — confirms our sweep
    // simulation actually ran and the overlay never lived under it.
    expect(viewer.pageDiv.children.length).toBe(0);
  });

  it("survives a zoom-driven page-div sweep (zoom shares the rotation root cause)", () => {
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    render(<HighlightOverlay pdfViewer={viewer} page={1} bbox={[0, 0, 500, 500]} />);

    expect(viewer.container.querySelector(".pdfv-highlight")).not.toBeNull();

    // Sweep the page div as `PDFPageView.update({ scale })` would.
    const pageChildren = Array.from(viewer.pageDiv.childNodes);
    for (let i = pageChildren.length - 1; i >= 0; i--) {
      pageChildren[i]?.remove();
    }

    // Fire `scalechanging` with a 2× viewport.
    const transform = (x: number, y: number): [number, number] => [x * 2, (1000 - y) * 2];
    const scaledViewport = {
      viewBox: [0, 0, 1000, 1000],
      width: 2000,
      height: 2000,
      rotation: 0,
      scale: 2,
      transform: [2, 0, 0, -2, 0, 2000],
      convertToViewportRectangle: (r: number[]) => {
        const tl = transform(r[0] ?? 0, r[1] ?? 0);
        const br = transform(r[2] ?? 0, r[3] ?? 0);
        return [tl[0], tl[1], br[0], br[1]];
      },
      convertToPdfPoint: (x: number, y: number) => [x / 2, 1000 - y / 2],
    } as unknown as PageViewport;
    viewer.getPageView.mockReturnValue({ div: viewer.pageDiv, viewport: scaledViewport });
    act(() => viewer.eventBus.dispatch("scalechanging", { scale: 2 }));

    const after = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(after).not.toBeNull();
    expect(after?.parentElement).toBe(viewer.container);
    // Geometry tracked the new scale (bbox 500x500 in 1000-unit viewBox →
    // 1000x1000 px at 2x).
    expect(after?.style.width).toBe("1000px");
    expect(after?.style.height).toBe("1000px");
  });

  it("re-anchors to the new container reference if pdfjs swaps the page div across re-mount", () => {
    // Defensive: even if pdfjs hands back a fresh page-div instance on the
    // next `pagerendered` (e.g. across a `setDocument` call we missed), the
    // overlay should pick up the new div via the snapshot refresh and stay
    // attached to the (stable) container.
    const viewer = makeViewer({ viewport: makeIdentityViewport() });
    render(<HighlightOverlay pdfViewer={viewer} page={1} bbox={[0, 0, 1000, 1000]} />);
    expect(viewer.container.querySelector(".pdfv-highlight")).not.toBeNull();

    // Swap the page div for a brand-new element (mirrors pdfjs constructing a
    // fresh `PDFPageView` after `_resetView()`).
    const freshPageDiv = document.createElement("div");
    freshPageDiv.className = "page";
    viewer.container.appendChild(freshPageDiv);
    viewer.getPageView.mockReturnValue({ div: freshPageDiv, viewport: makeIdentityViewport() });
    act(() => viewer.eventBus.dispatch("pagerendered", { pageNumber: 1 }));

    const overlay = viewer.container.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(overlay).not.toBeNull();
    expect(overlay?.parentElement).toBe(viewer.container);
  });
});
