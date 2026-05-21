import { act, fireEvent, render, waitFor } from "@testing-library/react";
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
  currentScale: number;
  pagesRotation: number;
}

const { viewerInstances } = vi.hoisted(() => {
  return { viewerInstances: [] as FakeViewer[] };
});

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 4,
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
    pagesCount = 4;
    setDocument = vi.fn();
    cleanup = vi.fn();
    private _page = 1;
    private _scale = 1;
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
      this.eventBus.dispatch("scalechanging", { scale: value });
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

import { PdfViewer, ZoomControls } from "../src";

/**
 * Render `<PdfViewer><node></PdfViewer>` and wait until the React tree has
 * not only the viewer instance, but ALSO an active event-bus subscription
 * for `pagechanging` — that's the proxy we use to know `useViewerState`'s
 * `useSyncExternalStore` subscription has committed. Without this gate the
 * `waitFor(viewerInstances.length > 0)` pattern can return between
 * `setPdfViewer(viewer)` (the viewer is in the array) and the next React
 * commit (the subscription is attached), letting subsequent event dispatches
 * disappear into the void on parallel-test load.
 */
async function mountWithViewerReady(node: React.ReactNode) {
  viewerInstances.length = 0;
  const result = render(<PdfViewer url="/sample.pdf">{node}</PdfViewer>);
  await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
  const liveViewer = () => viewerInstances[viewerInstances.length - 1];
  // `useSyncExternalStore.subscribe` runs after the commit that lights up
  // pdfViewer. We dispatch `pagesloaded` repeatedly until React picks it up
  // — that proves the subscription is live before subsequent assertions.
  await waitFor(() => {
    const v = liveViewer();
    if (!v) throw new Error("no viewer");
    act(() => v.eventBus.dispatch("pagesloaded", {}));
    const currentPercent = result.container.querySelector(
      ".pdfv-zoom-controls-current",
    )?.textContent;
    expect(currentPercent).toBeTruthy();
  });
  return { ...result, liveViewer };
}

describe("<ZoomControls />", () => {
  it("zoom-in button increases the viewer scale", async () => {
    const { container, liveViewer } = await mountWithViewerReady(<ZoomControls />);
    const zoomIn = container.querySelector('button[aria-label="Zoom in"]') as HTMLButtonElement;
    fireEvent.click(zoomIn);
    await waitFor(() => expect(liveViewer()?.currentScale).toBeGreaterThan(1));
  });

  it("zoom-out button decreases the viewer scale", async () => {
    const { container, liveViewer } = await mountWithViewerReady(<ZoomControls />);
    const zoomOut = container.querySelector('button[aria-label="Zoom out"]') as HTMLButtonElement;
    fireEvent.click(zoomOut);
    await waitFor(() => {
      const s = liveViewer()?.currentScale ?? 1;
      expect(s).toBeLessThan(1);
    });
  });

  it("reset-to-100% button restores zoom to 1.0", async () => {
    const { container, liveViewer } = await mountWithViewerReady(<ZoomControls />);
    // Bump zoom away from 1 first so the reset is observable.
    act(() => {
      const v = liveViewer();
      if (v) v.currentScale = 2;
    });
    await waitFor(() => expect(liveViewer()?.currentScale).toBe(2));

    const resetBtn = container.querySelector(
      'button[aria-label="Reset zoom to 100%"]',
    ) as HTMLButtonElement;
    fireEvent.click(resetBtn);
    await waitFor(() => expect(liveViewer()?.currentScale).toBe(1));
  });

  it("preset dropdown emits the selected scale", async () => {
    const { container, liveViewer } = await mountWithViewerReady(
      <ZoomControls presets={[0.25, 0.5, 1, 2, 4]} />,
    );
    const select = container.querySelector('select[aria-label="Zoom preset"]') as HTMLSelectElement;
    expect(select).toBeInTheDocument();
    // The preset dropdown should render every supplied option.
    const options = Array.from(select.querySelectorAll("option")).map((o) => o.value);
    expect(options).toEqual(expect.arrayContaining(["0.25", "0.5", "1", "2", "4"]));
    fireEvent.change(select, { target: { value: "4" } });
    await waitFor(() => expect(liveViewer()?.currentScale).toBe(4));
  });

  it("displays the current zoom percent rounded", async () => {
    const { container, liveViewer } = await mountWithViewerReady(<ZoomControls />);
    // Poll the percent label to reflect the updated scale. Polling inside
    // `waitFor` shields us from any single missed event tick under load —
    // the eventual-consistency contract is what matters for this assertion.
    await waitFor(() => {
      const v = liveViewer();
      if (!v) throw new Error("no viewer");
      act(() => {
        v.currentScale = 1.5;
      });
      expect(container.querySelector(".pdfv-zoom-controls-current")?.textContent).toBe("150%");
    });
  });
});
