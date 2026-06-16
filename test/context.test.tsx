import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { usePdfContext } from "../src";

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
  currentScale: number;
  currentScaleValue: string;
  pagesRotation: number;
}

const { viewerInstances } = vi.hoisted(() => {
  return { viewerInstances: [] as FakeViewer[] };
});

vi.mock("../src/lib/pdfjs", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 5,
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
    pagesCount = 5;
    setDocument = vi.fn();
    cleanup = vi.fn();
    private _page = 1;
    private _scale = 1;
    private _scaleValue: string = "auto";
    private _rotation = 0;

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
      this._page = value;
      this.eventBus.dispatch("pagechanging", { pageNumber: value });
    }

    get currentScale(): number {
      return this._scale;
    }
    set currentScale(value: number) {
      this._scale = value;
      // Numeric assignment — pdf.js also writes the numeric value back to
      // `_currentScaleValue` and dispatches without `presetValue`.
      this._scaleValue = String(value);
      this.eventBus.dispatch("scalechanging", { scale: value });
    }

    get currentScaleValue(): string {
      return this._scaleValue;
    }
    set currentScaleValue(value: string) {
      // Mirror pdf.js: a keyword updates the scale value, recomputes a
      // numeric scale (we just keep the prior numeric value for the stub),
      // and dispatches `scalechanging` with `presetValue` set.
      this._scaleValue = value;
      this.eventBus.dispatch("scalechanging", { scale: this._scale, presetValue: value });
    }

    get pagesRotation(): number {
      return this._rotation;
    }
    set pagesRotation(value: number) {
      this._rotation = value;
      this.eventBus.dispatch("rotationchanging", { pagesRotation: value });
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfViewer } from "../src";

interface ContextProbeProps {
  onValue: (value: ReturnType<typeof usePdfContext>) => void;
}

function ContextProbe({ onValue }: ContextProbeProps) {
  const value = usePdfContext();
  onValue(value);
  return null;
}

// Standalone component that ALWAYS calls the hook — used to assert the
// outside-provider throw. Kept separate from `ContextProbe` so the success
// path can have its own non-throwing call site.
function ThrowingProbe() {
  usePdfContext();
  return null;
}

describe("usePdfContext", () => {
  it("throws when called outside a <PdfViewer /> subtree", () => {
    // Suppress React's noisy "uncaught" boundary log — we are deliberately
    // triggering the throw path here.
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() => render(<ThrowingProbe />)).toThrow(/must be used within <PdfViewer>/);
    } finally {
      errSpy.mockRestore();
    }
  });

  it("returns a usable context with the initial empty-state values when url is undefined", () => {
    const captured: Array<ReturnType<typeof usePdfContext>> = [];
    render(
      <PdfViewer url={undefined}>
        <ContextProbe
          onValue={(value) => {
            if (value) captured.push(value);
          }}
        />
      </PdfViewer>,
    );
    expect(captured.length).toBeGreaterThan(0);
    const last = captured[captured.length - 1];
    if (!last) throw new Error("expected captured context");
    expect(last.currentPage).toBe(0);
    expect(last.totalPages).toBe(0);
    expect(last.zoom).toBe(1);
    expect(last.rotation).toBe(0);
    expect(last.isLoading).toBe(false);
    // Setters exist and do not throw — they are documented no-ops here.
    expect(() => last.setPage(2)).not.toThrow();
    expect(() => last.setZoom(2)).not.toThrow();
    expect(() => last.setRotation(90)).not.toThrow();
  });

  it("mirrors viewer state for currentPage / totalPages / zoom / rotation", async () => {
    viewerInstances.length = 0;
    const captured: Array<ReturnType<typeof usePdfContext>> = [];
    render(
      <PdfViewer url="/sample.pdf">
        <ContextProbe
          onValue={(value) => {
            if (value) captured.push(value);
          }}
        />
      </PdfViewer>,
    );

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    // Always reach for the LATEST viewer — React's dev-mode strict double-
    // mount can push two instances into the shared array; the older one has
    // already been `cleanup`'d by the time we read.
    const liveViewer = () => viewerInstances[viewerInstances.length - 1];

    // Poll `pagesloaded` through `waitFor` so a single missed event tick can
    // self-heal on the next retry. This also serves as the gate that proves
    // the React-side subscription is live before subsequent assertions.
    await waitFor(() => {
      const v = liveViewer();
      if (!v) throw new Error("no viewer");
      act(() => v.eventBus.dispatch("pagesloaded", {}));
      const last = captured[captured.length - 1];
      expect(last?.totalPages).toBe(5);
    });

    // Drive page / zoom / rotation through the viewer; the snapshot should
    // mirror each change via the event bus subscription.
    const v = liveViewer();
    if (!v) throw new Error("no viewer");
    act(() => {
      v.currentPageNumber = 3;
    });
    await waitFor(() => expect(captured[captured.length - 1]?.currentPage).toBe(3));

    act(() => {
      v.currentScale = 1.5;
    });
    await waitFor(() => expect(captured[captured.length - 1]?.zoom).toBe(1.5));

    act(() => {
      v.pagesRotation = 90;
    });
    await waitFor(() => expect(captured[captured.length - 1]?.rotation).toBe(90));
  });

  it("setters drive the viewer instance", async () => {
    viewerInstances.length = 0;
    let lastValue: ReturnType<typeof usePdfContext> | null = null;
    render(
      <PdfViewer url="/sample.pdf">
        <ContextProbe
          onValue={(value) => {
            if (value) lastValue = value;
          }}
        />
      </PdfViewer>,
    );

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    // Use the latest viewer — earlier mounts may linger in the shared array.
    const v = viewerInstances[viewerInstances.length - 1];
    if (!v) throw new Error("expected viewer");
    // Wait until the most recently captured context value points at this
    // viewer's setters (i.e. the React-side commit landed and we have stable
    // callbacks).
    await waitFor(() => {
      expect(lastValue).not.toBeNull();
      if (lastValue !== null) {
        // `isLoading` flips to `false` once `pdfDocument` is set, which is
        // the same commit that lights up the setters' viewer binding.
        expect((lastValue as ReturnType<typeof usePdfContext>).isLoading).toBe(false);
      }
    });
    if (lastValue === null) throw new Error("expected captured context");
    const value: ReturnType<typeof usePdfContext> = lastValue;

    act(() => value.setPage(4));
    expect(v.currentPageNumber).toBe(4);

    act(() => value.setZoom(2));
    expect(v.currentScale).toBe(2);

    act(() => value.setZoomMode("page-width"));
    expect(v.currentScaleValue).toBe("page-width");

    act(() => value.setRotation(180));
    expect(v.pagesRotation).toBe(180);
  });

  it("reports isLoading=true while the document is in flight, then flips to false", async () => {
    // The default mock resolves the document asynchronously via
    // `Promise.resolve`. Synchronously after render the initial commit sees
    // `pdfDocument === null` and the context reflects that. After the promise
    // settles the post-load commit observes `pdfDocument !== null` and
    // `isLoading` flips to `false`. We assert both states explicitly — and
    // wait for the second one before returning so React does not commit
    // post-load work after Vitest has torn down jsdom (the source of the
    // intermittent "ReferenceError: window is not defined" unhandled error
    // in concurrent suites).
    viewerInstances.length = 0;
    let synchronousValue: ReturnType<typeof usePdfContext> | null = null;
    let latestValue: ReturnType<typeof usePdfContext> | null = null;
    render(
      <PdfViewer url="/sample.pdf">
        <ContextProbe
          onValue={(value) => {
            if (synchronousValue === null) {
              synchronousValue = value;
            }
            latestValue = value;
          }}
        />
      </PdfViewer>,
    );
    expect(synchronousValue).not.toBeNull();
    if (synchronousValue !== null) {
      expect((synchronousValue as ReturnType<typeof usePdfContext>).isLoading).toBe(true);
    }
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    await waitFor(() => {
      expect(latestValue).not.toBeNull();
      if (latestValue !== null) {
        expect((latestValue as ReturnType<typeof usePdfContext>).isLoading).toBe(false);
      }
    });
  });
});
