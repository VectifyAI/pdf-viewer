import { render, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Container-resize regression:
//
//   pdf.js's PDFViewer reflows pages on `currentScaleValue = <keyword>` but
//   numeric scales (`viewer.currentScale = 1.5`) are pinned. Without the
//   host's ResizeObserver compensating, a shrunken side panel leaves a
//   numerically-zoomed PDF wider than its container — horizontal scrollbar
//   and visual overflow.
//
// We assert the post-fix invariant: when the container width changes,
// - named-mode (`"auto"` / `"page-width"` / …): the keyword is re-applied
//   so pdf.js recomputes against the new size;
// - numeric-mode (`"1.5"` etc.): `currentScale` is scaled proportionally
//   to the new width.
//
// We don't render real PDF pages here — pdf.js itself is mocked, and the
// test drives the observer manually so the proportional-scaling math is
// the unit under test.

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

// Mock the pdf.js viewer module. `vi.mock` is hoisted, so we can't reference
// `FakePDFViewer` from an outer scope — use `vi.hoisted` to create a shared
// instances array that both the factory and the test bodies can read.
const { viewerInstances } = vi.hoisted(() => ({
  viewerInstances: [] as FakePDFViewerLike[],
}));

interface FakePDFViewerLike {
  container: HTMLDivElement;
  viewer: HTMLDivElement;
  pagesCount: number;
  currentPageNumber: number;
  currentScale: number;
  currentScaleValue: string | null;
  setDocument: ReturnType<typeof vi.fn>;
  cleanup: ReturnType<typeof vi.fn>;
}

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
    currentScale = 1;
    currentScaleValue: string | null = "auto";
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

// Capture the live ResizeObserver callback so the test can synthesise size
// changes by setting `clientWidth` and invoking it directly.
type ResizeObserverCallback = (entries: ResizeObserverEntry[], observer: ResizeObserver) => void;
const observers: Array<{ target: Element | null; callback: ResizeObserverCallback }> = [];

class CapturingResizeObserver {
  private record: { target: Element | null; callback: ResizeObserverCallback };
  constructor(callback: ResizeObserverCallback) {
    this.record = { target: null, callback };
    observers.push(this.record);
  }
  observe(target: Element): void {
    this.record.target = target;
  }
  unobserve(): void {}
  disconnect(): void {}
}

import { PdfViewer } from "../src";

function setClientWidth(el: Element, width: number): void {
  Object.defineProperty(el, "clientWidth", { configurable: true, value: width });
}

function fireResize(): void {
  for (const o of observers) {
    if (!o.target) continue;
    o.callback(
      [
        {
          target: o.target,
          contentRect: o.target.getBoundingClientRect(),
          borderBoxSize: [{ inlineSize: o.target.clientWidth, blockSize: 0 }],
          contentBoxSize: [{ inlineSize: o.target.clientWidth, blockSize: 0 }],
          devicePixelContentBoxSize: [{ inlineSize: o.target.clientWidth, blockSize: 0 }],
        } as unknown as ResizeObserverEntry,
      ],
      o as unknown as ResizeObserver,
    );
  }
}

beforeEach(() => {
  viewerInstances.length = 0;
  observers.length = 0;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = CapturingResizeObserver;
});

async function mountAndGetViewer(): Promise<{ viewer: FakePDFViewerLike; container: Element }> {
  render(<PdfViewer url="/sample.pdf" />);
  await waitFor(() => expect(viewerInstances[0]).toBeDefined());
  await waitFor(() => expect(observers[0]?.target).not.toBeNull());
  const viewer = viewerInstances[0];
  if (!viewer) throw new Error("PDFViewer instance was not captured");
  const target = observers[0]?.target;
  if (!target) throw new Error("ResizeObserver did not observe a target");
  return { viewer, container: target };
}

describe("<PdfViewer /> container resize", () => {
  it("re-applies the keyword scale in named mode so pdf.js reflows", async () => {
    const { viewer, container } = await mountAndGetViewer();
    viewer.currentScaleValue = "auto";
    setClientWidth(container, 800);

    // First callback is the "armed" baseline — must not write.
    act(() => fireResize());
    expect(viewer.currentScaleValue).toBe("auto");

    // Width changes; expect the keyword to be re-assigned (which in pdf.js
    // triggers a recompute, since the setter is idempotent only for the
    // *value*, not for the reflow side-effect).
    setClientWidth(container, 500);
    const setterSpy = vi.fn();
    Object.defineProperty(viewer, "currentScaleValue", {
      configurable: true,
      get: () => "auto",
      set: setterSpy,
    });
    act(() => fireResize());
    expect(setterSpy).toHaveBeenCalledWith("auto");
  });

  it.each([
    { from: 800, to: 400, expected: 0.75 },
    { from: 500, to: 1000, expected: 3.0 },
    { from: 600, to: 900, expected: 2.25 },
  ])("scales numeric zoom proportionally ($from→$to → ×$expected)", async ({
    from,
    to,
    expected,
  }) => {
    const { viewer, container } = await mountAndGetViewer();
    // Numeric mode: pdf.js writes a numeric string into `currentScaleValue`
    // when the consumer assigns `currentScale = N`.
    viewer.currentScale = 1.5;
    viewer.currentScaleValue = "1.5";

    // Arm at the baseline width.
    setClientWidth(container, from);
    act(() => fireResize());
    expect(viewer.currentScale).toBe(1.5);

    // Resize. New scale should be old × (newWidth / oldWidth).
    setClientWidth(container, to);
    act(() => fireResize());
    expect(viewer.currentScale).toBeCloseTo(1.5 * (to / from));
    // Also a sanity check against the parametrised expected ratio.
    expect(viewer.currentScale).toBeCloseTo(expected);
  });

  it("no-ops when width is unchanged (avoids feedback loops with native resize event)", async () => {
    const { viewer, container } = await mountAndGetViewer();
    viewer.currentScale = 2;
    viewer.currentScaleValue = "2";
    setClientWidth(container, 600);
    act(() => fireResize());
    expect(viewer.currentScale).toBe(2);
    // Same width again — must not touch the scale.
    act(() => fireResize());
    expect(viewer.currentScale).toBe(2);
  });

  it("skips while container width is 0 (hidden ancestor)", async () => {
    const { viewer, container } = await mountAndGetViewer();
    viewer.currentScale = 1.25;
    viewer.currentScaleValue = "1.25";
    setClientWidth(container, 600);
    act(() => fireResize()); // baseline

    // Container hidden → clientWidth=0. Must not divide by zero or scale to 0.
    setClientWidth(container, 0);
    act(() => fireResize());
    expect(viewer.currentScale).toBe(1.25);

    // When it comes back visible at the original width, no scaling either
    // — the in-between zero reset the baseline.
    setClientWidth(container, 600);
    act(() => fireResize());
    expect(viewer.currentScale).toBe(1.25);
  });
});
