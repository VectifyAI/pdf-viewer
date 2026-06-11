import { render, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Mouse-pan promotion rule:
//   At scale > 1 the host installs a pointerdown listener that *may*
//   become a pan gesture — but only after the pointer travels past a
//   small activation threshold. Below that, the gesture is treated as a
//   click so the browser's native text selection runs unimpeded.
//
// Regressions we guard against:
//   - pointerdown alone must NOT preventDefault (or text-selection start
//     gets eaten — what we observed in pageindex-chat after switching the
//     default zoom mode to page-width).
//   - A small jitter (< threshold) must NOT promote to pan either.
//   - A real drag (>= threshold) MUST preventDefault on the move that
//     crosses the threshold and scroll the container by the full delta.

interface FakePDFViewerLike {
  container: HTMLDivElement;
  viewer: HTMLDivElement;
  currentScale: number;
  currentScaleValue: string | null;
}
const { viewerInstances } = vi.hoisted(() => ({
  viewerInstances: [] as FakePDFViewerLike[],
}));

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 3,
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
    dispatch = vi.fn();
    on = vi.fn();
    off = vi.fn();
  }
  class FakePDFLinkService {
    setViewer = vi.fn();
    setDocument = vi.fn();
  }
  class FakePDFViewer {
    container: HTMLDivElement;
    viewer: HTMLDivElement;
    linkService: FakePDFLinkService;
    eventBus: FakeEventBus;
    pagesCount = 3;
    currentPageNumber = 1;
    currentScale = 2; // > 1 so the pan path is live by default in these tests
    currentScaleValue: string | null = "2";
    setDocument = vi.fn();
    cleanup = vi.fn();

    constructor(options: {
      container: HTMLDivElement;
      viewer: HTMLDivElement;
      linkService: FakePDFLinkService;
      eventBus: FakeEventBus;
    }) {
      this.container = options.container;
      this.viewer = options.viewer;
      this.linkService = options.linkService;
      this.eventBus = options.eventBus;
      viewerInstances.push(this as unknown as FakePDFViewerLike);
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfViewer } from "../src";

function makePointerEvent(type: string, init: Partial<PointerEventInit>): PointerEvent {
  // jsdom PointerEvent is incomplete; spread our own fields and let the
  // listeners read clientX / clientY / pointerId / button off the result.
  const ev = new Event(type, { bubbles: true, cancelable: true }) as PointerEvent;
  Object.assign(ev, {
    pointerId: 1,
    button: 0,
    clientX: 0,
    clientY: 0,
    ...init,
  });
  return ev;
}

async function mountAndGetContainer(): Promise<HTMLElement> {
  render(<PdfViewer url="/sample.pdf" />);
  await waitFor(() => expect(viewerInstances[0]).toBeDefined());
  const v = viewerInstances[0];
  if (!v) throw new Error("viewer not captured");
  // Give the container synthetic scroll metrics so scrollLeft writes stick.
  Object.defineProperty(v.container, "scrollWidth", { configurable: true, value: 10000 });
  Object.defineProperty(v.container, "scrollHeight", { configurable: true, value: 10000 });
  // Pointer capture isn't implemented in jsdom; stub so the production
  // path doesn't throw mid-handler. Errors are intentionally swallowed
  // there too, this just keeps the test log clean.
  v.container.setPointerCapture = vi.fn();
  v.container.releasePointerCapture = vi.fn();
  return v.container;
}

describe("<PdfViewer /> mouse pan", () => {
  beforeEach(() => {
    viewerInstances.length = 0;
  });

  it("does NOT preventDefault on the initial pointerdown", async () => {
    const container = await mountAndGetContainer();
    const down = makePointerEvent("pointerdown", { clientX: 100, clientY: 100 });
    act(() => {
      container.dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(false);
  });

  it("treats a sub-threshold jitter as a click (no preventDefault, no scroll)", async () => {
    const container = await mountAndGetContainer();
    container.scrollLeft = 0;
    container.scrollTop = 0;

    act(() => {
      container.dispatchEvent(makePointerEvent("pointerdown", { clientX: 100, clientY: 100 }));
    });
    const move = makePointerEvent("pointermove", { clientX: 102, clientY: 101 });
    act(() => {
      container.dispatchEvent(move);
    });
    act(() => {
      container.dispatchEvent(makePointerEvent("pointerup", { clientX: 102, clientY: 101 }));
    });

    expect(move.defaultPrevented).toBe(false);
    expect(container.scrollLeft).toBe(0);
    expect(container.scrollTop).toBe(0);
  });

  it("promotes to pan once the pointer crosses the activation threshold", async () => {
    const container = await mountAndGetContainer();
    container.scrollLeft = 0;
    container.scrollTop = 0;

    act(() => {
      container.dispatchEvent(makePointerEvent("pointerdown", { clientX: 100, clientY: 100 }));
    });

    // Small jitter first — must NOT promote.
    const jitter = makePointerEvent("pointermove", { clientX: 101, clientY: 100 });
    act(() => {
      container.dispatchEvent(jitter);
    });
    expect(jitter.defaultPrevented).toBe(false);
    expect(container.scrollLeft).toBe(0);

    // Cross the threshold — must promote, preventDefault, and scroll by
    // the *full* delta from pointerdown (not just the post-threshold tail).
    const promote = makePointerEvent("pointermove", { clientX: 130, clientY: 120 });
    act(() => {
      container.dispatchEvent(promote);
    });
    expect(promote.defaultPrevented).toBe(true);
    expect(container.scrollLeft).toBe(-(130 - 100));
    expect(container.scrollTop).toBe(-(120 - 100));

    // Continued movement keeps panning without re-promoting.
    const more = makePointerEvent("pointermove", { clientX: 150, clientY: 140 });
    act(() => {
      container.dispatchEvent(more);
    });
    expect(container.scrollLeft).toBe(-(150 - 100));
    expect(container.scrollTop).toBe(-(140 - 100));

    act(() => {
      container.dispatchEvent(makePointerEvent("pointerup", { clientX: 150, clientY: 140 }));
    });
  });

  it("does nothing when currentScale <= 1", async () => {
    const container = await mountAndGetContainer();
    const v = viewerInstances[0];
    if (!v) throw new Error("viewer not captured");
    v.currentScale = 1;

    act(() => {
      container.dispatchEvent(makePointerEvent("pointerdown", { clientX: 100, clientY: 100 }));
    });
    const farMove = makePointerEvent("pointermove", { clientX: 200, clientY: 200 });
    act(() => {
      container.dispatchEvent(farMove);
    });
    // Listener never installed → move propagates unaltered, container
    // doesn't scroll.
    expect(farMove.defaultPrevented).toBe(false);
    expect(container.scrollLeft).toBe(0);
  });
});
