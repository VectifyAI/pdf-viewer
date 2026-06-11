import { act, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PdfViewer, type PdfViewerHandle } from "../src";

// ---------------------------------------------------------------------------
// pdf.js mocks
// ---------------------------------------------------------------------------
//
// Same shape as `pdf-viewer.scroll-to-region.test.tsx`. We duplicate the fake
// because vitest evaluates `vi.mock` factories per test file — sharing the
// scaffolding via a helper module would force every file to import it and
// pull the same caveats.
//
// What we additionally instrument here:
// - `container.scrollTop` setter records every write — lets us assert the
//   `topOffset` lands at the right pixel value.
// - `container.clientHeight` is fixed at 600 so the `topOffsetRatio` math
//   has a stable basis.
// - `container.getBoundingClientRect` / page div getBoundingClientRect are
//   stubbed to return zero-origin rects — keeps the direct-scroll math
//   deterministic across jsdom versions.

interface FakeViewer {
  scrollTopWrites: number[];
  scrollPageIntoViewCalls: number;
  currentScaleWrites: number[];
  currentScale: number;
  container: HTMLDivElement;
}

const { viewerInstances } = vi.hoisted(() => ({
  viewerInstances: [] as FakeViewer[],
}));

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 5,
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
    scrollTopWrites: number[] = [];
    scrollPageIntoViewCalls = 0;
    // currentScale is a real assignable field on the fake so production code's
    // `viewer.currentScale = 1` (the resetZoom path) lands somewhere we can
    // assert against.
    private _currentScale = 1;
    get currentScale() {
      return this._currentScale;
    }
    set currentScale(value: number) {
      this._currentScale = value;
      this.currentScaleWrites.push(value);
    }
    currentScaleWrites: number[] = [];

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
          this.scrollTopWrites.push(next);
        },
      });
      // Stable 600 px clientHeight so `topOffsetRatio` math is predictable.
      Object.defineProperty(this.container, "clientHeight", {
        configurable: true,
        get: () => 600,
      });
      // Zero-origin rects keep the direct-scroll geometry independent of
      // jsdom's quirky bounding-rect implementation. The maths reduce to
      // `target = max(0, bboxRect.top - topOffset)`.
      this.container.getBoundingClientRect = () =>
        ({ top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0 }) as DOMRect;
      viewerInstances.push(this as never);
    }

    scrollPageIntoView() {
      this.scrollPageIntoViewCalls += 1;
    }

    private pageDivs = new Map<number, HTMLElement>();
    getPageView(idx: number) {
      const existing = this.pageDivs.get(idx);
      const div = existing ?? document.createElement("div");
      if (!existing) {
        div.className = "page";
        div.getBoundingClientRect = () =>
          ({ top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0 }) as DOMRect;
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

describe("<PdfViewer /> — highlight options (fade + topOffset)", () => {
  beforeEach(() => {
    viewerInstances.length = 0;
    document.body.replaceChildren();
    // Drive timers manually so we can step past `autoFadeAfterMs` and
    // `fadeDurationMs` without sleeping.
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ---------------------------------------------------------------------------
  // topOffset / topOffsetRatio
  // ---------------------------------------------------------------------------

  it("applies highlightTopOffset to subtract from the resolved scrollTop", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" highlightTopOffset={120} />);

    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer instance");

    // Without an offset the bbox top would land at `bboxRect.top`, here some
    // positive value reflecting the page geometry. With a 120 px offset that
    // resolved value is reduced by 120 (clamped to >= 0).
    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600]));
    await vi.waitFor(() => expect(v.scrollTopWrites.length).toBeGreaterThan(0));
    const withOffset = v.scrollTopWrites[0] ?? 0;

    // Recreate a fresh tree to read the "no offset" baseline against the
    // same viewport math.
    document.body.replaceChildren();
    viewerInstances.length = 0;
    const ref2 = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref2} url="/sample.pdf" />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v2 = viewerInstances[0];
    if (!v2) throw new Error("expected viewer instance");
    act(() => ref2.current?.scrollToRegion(1, [100, 300, 500, 600]));
    await vi.waitFor(() => expect(v2.scrollTopWrites.length).toBeGreaterThan(0));
    const noOffset = v2.scrollTopWrites[0] ?? 0;

    // `topOffset` reduces the target by exactly 120 px (clamped to >= 0).
    expect(noOffset - withOffset).toBe(Math.min(120, noOffset));
  });

  it("applies highlightTopOffsetRatio against the container clientHeight", async () => {
    const ref = createRef<PdfViewerHandle>();
    // 1/3 of 600 px = 200 px expected offset.
    render(<PdfViewer ref={ref} url="/sample.pdf" highlightTopOffsetRatio={1 / 3} />);

    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer instance");

    act(() => ref.current?.scrollToRegion(1, [100, 500, 500, 700]));
    await vi.waitFor(() => expect(v.scrollTopWrites.length).toBeGreaterThan(0));
    const withRatio = v.scrollTopWrites[0] ?? 0;

    document.body.replaceChildren();
    viewerInstances.length = 0;
    const ref2 = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref2} url="/sample.pdf" />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v2 = viewerInstances[0];
    if (!v2) throw new Error("expected viewer instance");
    act(() => ref2.current?.scrollToRegion(1, [100, 500, 500, 700]));
    await vi.waitFor(() => expect(v2.scrollTopWrites.length).toBeGreaterThan(0));
    const noOffset = v2.scrollTopWrites[0] ?? 0;

    // 1/3 of clientHeight (600) = 200, clamped against the baseline.
    expect(noOffset - withRatio).toBe(Math.min(200, noOffset));
  });

  it("prefers topOffset (pixels) over topOffsetRatio when both are set", async () => {
    const ref = createRef<PdfViewerHandle>();
    // ratio would request 1/2 of 600 = 300 px; px wins with 50 px.
    render(
      <PdfViewer
        ref={ref}
        url="/sample.pdf"
        highlightTopOffset={50}
        highlightTopOffsetRatio={1 / 2}
      />,
    );

    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer instance");

    act(() => ref.current?.scrollToRegion(1, [100, 600, 500, 800]));
    await vi.waitFor(() => expect(v.scrollTopWrites.length).toBeGreaterThan(0));
    const withBoth = v.scrollTopWrites[0] ?? 0;

    document.body.replaceChildren();
    viewerInstances.length = 0;
    const ref2 = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref2} url="/sample.pdf" highlightTopOffset={50} />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v2 = viewerInstances[0];
    if (!v2) throw new Error("expected viewer instance");
    act(() => ref2.current?.scrollToRegion(1, [100, 600, 500, 800]));
    await vi.waitFor(() => expect(v2.scrollTopWrites.length).toBeGreaterThan(0));
    const pxOnly = v2.scrollTopWrites[0] ?? 0;

    // Both-set value must match px-only — ratio was ignored.
    expect(withBoth).toBe(pxOnly);
  });

  it("per-call options.topOffset overrides the prop default", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" highlightTopOffset={0} />);

    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer instance");

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600], { topOffset: 80 }));
    await vi.waitFor(() => expect(v.scrollTopWrites.length).toBeGreaterThan(0));
    const overridden = v.scrollTopWrites[0] ?? 0;

    document.body.replaceChildren();
    viewerInstances.length = 0;
    const ref2 = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref2} url="/sample.pdf" />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v2 = viewerInstances[0];
    if (!v2) throw new Error("expected viewer instance");
    act(() => ref2.current?.scrollToRegion(1, [100, 300, 500, 600]));
    await vi.waitFor(() => expect(v2.scrollTopWrites.length).toBeGreaterThan(0));
    const baseline = v2.scrollTopWrites[0] ?? 0;

    // The per-call options.topOffset wins over the prop (which was 0) and
    // shifts the resolved scrollTop down by 80 px (clamped to >= 0).
    expect(baseline - overridden).toBe(Math.min(80, baseline));
  });

  // ---------------------------------------------------------------------------
  // autoFadeAfterMs / fadeDurationMs
  // ---------------------------------------------------------------------------

  it("fades the highlight out after highlightAutoFadeMs and removes it after the fade", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(
      <PdfViewer
        ref={ref}
        url="/sample.pdf"
        highlightAutoFadeMs={1000}
        highlightFadeDurationMs={500}
      />,
    );

    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600]));

    // Highlight starts opaque (`fading=false` → opacity 1).
    await vi.waitFor(() => expect(document.querySelector(".pdfv-highlight")).not.toBeNull());
    const initial = document.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(initial?.style.opacity).toBe("1");
    // `data-pdfv-highlight-fading` is undefined until the fade arms.
    expect(initial?.hasAttribute("data-pdfv-highlight-fading")).toBe(false);

    // Step past the fade-start delay. After the timer fires the overlay
    // sets `fading=true`, which flips opacity to 0 and stamps the data attr.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const mid = document.querySelector<HTMLDivElement>(".pdfv-highlight");
    expect(mid).not.toBeNull();
    expect(mid?.style.opacity).toBe("0");
    expect(mid?.hasAttribute("data-pdfv-highlight-fading")).toBe(true);

    // Step past the fade duration — the overlay is unmounted entirely.
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(document.querySelector(".pdfv-highlight")).toBeNull();
  });

  it("does not auto-fade when no autoFadeAfterMs is configured", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600]));
    await vi.waitFor(() => expect(document.querySelector(".pdfv-highlight")).not.toBeNull());

    // Advance generously — without an `autoFadeAfterMs` no timer should fire.
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(document.querySelector(".pdfv-highlight")).not.toBeNull();
    expect(document.querySelector<HTMLDivElement>(".pdfv-highlight")?.style.opacity).toBe("1");
  });

  it("per-call options.autoFadeAfterMs overrides the prop default", async () => {
    const ref = createRef<PdfViewerHandle>();
    // Prop says 5000ms; the call overrides with 200ms. Pad the fade-out
    // duration to 300ms so the two stages don't expire inside the same
    // `advanceTimersByTime` window — `setTimeout` queues that overlap are
    // flushed together by vi's fake timers.
    render(
      <PdfViewer
        ref={ref}
        url="/sample.pdf"
        highlightAutoFadeMs={5000}
        highlightFadeDurationMs={50}
      />,
    );
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    act(() =>
      ref.current?.scrollToRegion(1, [100, 300, 500, 600], {
        autoFadeAfterMs: 200,
        fadeDurationMs: 300,
      }),
    );
    await vi.waitFor(() => expect(document.querySelector(".pdfv-highlight")).not.toBeNull());

    // Past the per-call delay (200ms) the fade has armed.
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(document.querySelector<HTMLDivElement>(".pdfv-highlight")?.style.opacity).toBe("0");

    // Past the per-call fade duration the overlay is gone.
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(document.querySelector(".pdfv-highlight")).toBeNull();
  });

  it("a fade duration of 0 or undefined falls back to the 1000ms built-in default", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" highlightAutoFadeMs={100} />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600]));
    await vi.waitFor(() => expect(document.querySelector(".pdfv-highlight")).not.toBeNull());

    const overlay = document.querySelector<HTMLDivElement>(".pdfv-highlight");
    // The transition CSS reflects the resolved duration — 1000ms default
    // when no prop or override was provided.
    expect(overlay?.style.transition).toContain("1000ms");
  });

  // ---------------------------------------------------------------------------
  // clearFadeTimers cancellation
  // ---------------------------------------------------------------------------

  it("cancels an in-flight fade when clearHighlight is called", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(
      <PdfViewer
        ref={ref}
        url="/sample.pdf"
        highlightAutoFadeMs={1000}
        highlightFadeDurationMs={500}
      />,
    );
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600]));
    await vi.waitFor(() => expect(document.querySelector(".pdfv-highlight")).not.toBeNull());

    // Step partially into the fade-start delay, then clear.
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(document.querySelector<HTMLDivElement>(".pdfv-highlight")?.style.opacity).toBe("1");

    act(() => ref.current?.clearHighlight());
    expect(document.querySelector(".pdfv-highlight")).toBeNull();

    // Even after the original timer would have fired, no second-stage
    // mutation happens — the overlay stays removed.
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(document.querySelector(".pdfv-highlight")).toBeNull();
  });

  it("cancels the previous fade when scrollToRegion is called again", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(
      <PdfViewer
        ref={ref}
        url="/sample.pdf"
        highlightAutoFadeMs={1000}
        highlightFadeDurationMs={500}
      />,
    );
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600]));
    await vi.waitFor(() =>
      expect(
        document.querySelector(".pdfv-highlight")?.getAttribute("data-pdfv-highlight-page"),
      ).toBe("1"),
    );

    // 800ms in (200ms before the original fade would arm), kick a new
    // scroll. The previous timer is cancelled; the new highlight starts
    // fresh. `scrollToRegion` resolves the page via a microtask (`.then`),
    // so we wait until React has actually committed the page="2" overlay
    // before stepping past the original timer's deadline.
    act(() => {
      vi.advanceTimersByTime(800);
    });
    act(() => ref.current?.scrollToRegion(2, [200, 400, 600, 700]));
    await vi.waitFor(() =>
      expect(
        document.querySelector(".pdfv-highlight")?.getAttribute("data-pdfv-highlight-page"),
      ).toBe("2"),
    );

    // After the original 1000ms mark, the FIRST timer must NOT have flipped
    // the new overlay into `fading=true` (that'd indicate the previous
    // timer leaked through). 200ms more brings us to the 1000ms boundary
    // for the original timer.
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(document.querySelector<HTMLDivElement>(".pdfv-highlight")?.style.opacity).toBe("1");
    expect(
      document.querySelector(".pdfv-highlight")?.getAttribute("data-pdfv-highlight-page"),
    ).toBe("2");

    // The NEW timer arms at 800ms + 1000ms = 1800ms total. Step forward to
    // 1800ms (we're at 1000ms so add 800ms more).
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(document.querySelector<HTMLDivElement>(".pdfv-highlight")?.style.opacity).toBe("0");
  });

  // ---------------------------------------------------------------------------
  // resetZoom
  // ---------------------------------------------------------------------------

  it("does not touch currentScale when resetZoom is not requested", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer instance");
    // Simulate the consumer having zoomed in.
    v.currentScale = 1.5;
    v.currentScaleWrites.length = 0;

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600]));
    await vi.waitFor(() => expect(v.scrollTopWrites.length).toBeGreaterThan(0));

    expect(v.currentScaleWrites).toHaveLength(0);
    expect(v.currentScale).toBe(1.5);
  });

  it("resets zoom when ScrollToRegionOptions.resetZoom=true", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer instance");
    v.currentScale = 1.5;
    v.currentScaleWrites.length = 0;

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600], { resetZoom: true }));
    await vi.waitFor(() => expect(v.scrollTopWrites.length).toBeGreaterThan(0));

    expect(v.currentScaleWrites).toEqual([1]);
    expect(v.currentScale).toBe(1);
  });

  it("respects the highlightResetZoom prop default", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" highlightResetZoom />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer instance");
    v.currentScale = 2;
    v.currentScaleWrites.length = 0;

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600]));
    await vi.waitFor(() => expect(v.scrollTopWrites.length).toBeGreaterThan(0));

    expect(v.currentScaleWrites).toEqual([1]);
  });

  it("skips the scale write when the viewer is already at 1", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer instance");
    // currentScale starts at 1 in the fake constructor.
    v.currentScaleWrites.length = 0;

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600], { resetZoom: true }));
    await vi.waitFor(() => expect(v.scrollTopWrites.length).toBeGreaterThan(0));

    // The production code guards with `viewer.currentScale !== 1` so an
    // already-unitary viewer should see no redundant assignment.
    expect(v.currentScaleWrites).toHaveLength(0);
  });

  it("per-call resetZoom option overrides the prop default", async () => {
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" highlightResetZoom />);
    await vi.waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer instance");
    v.currentScale = 1.75;
    v.currentScaleWrites.length = 0;

    act(() => ref.current?.scrollToRegion(1, [100, 300, 500, 600], { resetZoom: false }));
    await vi.waitFor(() => expect(v.scrollTopWrites.length).toBeGreaterThan(0));

    expect(v.currentScaleWrites).toHaveLength(0);
    expect(v.currentScale).toBe(1.75);
  });
});
