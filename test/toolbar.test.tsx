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
      numPages: 10,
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
    pagesCount = 10;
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

import { PdfViewer } from "../src";

describe("<PdfViewer.Toolbar />", () => {
  it("renders the default subcomponents inside the toolbar shell", async () => {
    viewerInstances.length = 0;
    const { container, unmount } = render(
      <PdfViewer url="/sample.pdf">
        <PdfViewer.Toolbar />
      </PdfViewer>,
    );
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected viewer");
    act(() => v.eventBus.dispatch("pagesloaded", {}));

    const toolbar = container.querySelector(".pdfv-toolbar");
    expect(toolbar).toBeInTheDocument();
    expect(toolbar?.getAttribute("data-position")).toBe("bottom");
    // All three default subcomponents must be present.
    expect(container.querySelector("[data-pdfv-page-indicator]")).toBeInTheDocument();
    expect(container.querySelector("[data-pdfv-zoom-controls]")).toBeInTheDocument();
    expect(container.querySelector(".pdfv-rotation-control")).toBeInTheDocument();
    unmount();
  });

  it("renders position='top' with the top-edge data attribute", async () => {
    viewerInstances.length = 0;
    const { container } = render(
      <PdfViewer url="/sample.pdf">
        <PdfViewer.Toolbar position="top" />
      </PdfViewer>,
    );
    expect(container.querySelector(".pdfv-toolbar")?.getAttribute("data-position")).toBe("top");
    // Drain the deferred document promise so React's post-load commit happens
    // inside this test's frame rather than leaking into a sibling test.
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
  });

  it("propagates click on the Next button into a viewer page change", async () => {
    viewerInstances.length = 0;
    const { container } = render(
      <PdfViewer url="/sample.pdf">
        <PdfViewer.Toolbar />
      </PdfViewer>,
    );
    // Wait for the viewer to be created. React + test-environment effects can
    // double-invoke setup/cleanup pairs, so we always read the LATEST live
    // instance — `cleanup`'d instances stay in the array but the live one is
    // always the most recently pushed.
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const liveViewer = () => viewerInstances[viewerInstances.length - 1];
    act(() => liveViewer()?.eventBus.dispatch("pagesloaded", {}));

    const nextBtn = container.querySelector('button[aria-label="Next page"]') as HTMLButtonElement;
    expect(nextBtn).toBeInTheDocument();
    await waitFor(() => expect(nextBtn.disabled).toBe(false));
    fireEvent.click(nextBtn);
    // Read against the LIVE viewer rather than a captured snapshot — see the
    // comment above for why earlier viewers can linger in the array.
    await waitFor(() => expect(liveViewer()?.currentPageNumber).toBe(2));
  });

  it("renders children verbatim when provided", async () => {
    viewerInstances.length = 0;
    const { container, getByTestId } = render(
      <PdfViewer url="/sample.pdf">
        <PdfViewer.Toolbar>
          <span data-testid="custom-child">hello</span>
        </PdfViewer.Toolbar>
      </PdfViewer>,
    );
    expect(getByTestId("custom-child")).toBeInTheDocument();
    // Custom children replace the default layout — no default subcomponent
    // attributes should be present.
    expect(container.querySelector("[data-pdfv-page-indicator]")).toBeNull();
    expect(container.querySelector("[data-pdfv-zoom-controls]")).toBeNull();
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
  });

  it("renders the toolbar even when url is undefined (empty-viewer branch)", () => {
    const { container } = render(
      <PdfViewer url={undefined}>
        <PdfViewer.Toolbar />
      </PdfViewer>,
    );
    expect(container.querySelector(".pdfv-toolbar")).toBeInTheDocument();
    // The toolbar should render zeros and the buttons should be disabled
    // because totalPages=0 and isLoading=false.
    expect(
      container.querySelector("[data-pdfv-page-indicator] [aria-label='Next page']"),
    ).toHaveAttribute("disabled");
  });
});
