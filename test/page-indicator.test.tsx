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
      numPages: 8,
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
    pagesCount = 8;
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

import { PageIndicator, PdfViewer } from "../src";

async function mountWithViewerReady(node: React.ReactNode) {
  viewerInstances.length = 0;
  const result = render(<PdfViewer url="/sample.pdf">{node}</PdfViewer>);
  await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
  const liveViewer = () => viewerInstances[viewerInstances.length - 1];
  // `pagesloaded` propagation depends on React + jsdom committing the
  // re-render that the event-bus subscription queues. Under suite-wide
  // load this can take a tick or two; the helper polls until the live
  // viewer's `pagesCount` shows up in the page-indicator total to be sure
  // the React tree has caught up before the test asserts anything else.
  await waitFor(() => {
    const v = liveViewer();
    if (!v) throw new Error("no viewer");
    act(() => v.eventBus.dispatch("pagesloaded", {}));
    const total = result.container.querySelector(".pdfv-page-indicator-total")?.textContent;
    expect(total).toBe(String(v.pagesCount));
  });
  return { ...result, liveViewer };
}

describe("<PageIndicator />", () => {
  it("displays current / total pulled from context", async () => {
    const { container, liveViewer } = await mountWithViewerReady(<PageIndicator />);
    // Drive the viewer to page 3 so the input reflects it.
    act(() => {
      const v = liveViewer();
      if (v) v.currentPageNumber = 3;
    });
    await waitFor(() => {
      const input = container.querySelector(".pdfv-page-indicator-input") as HTMLInputElement;
      expect(input?.value).toBe("3");
    });
    expect(container.querySelector(".pdfv-page-indicator-total")?.textContent).toBe("8");
  });

  it("Enter on the input jumps to the requested page", async () => {
    const { container, liveViewer } = await mountWithViewerReady(<PageIndicator />);
    const input = container.querySelector(".pdfv-page-indicator-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(liveViewer()?.currentPageNumber).toBe(5));
  });

  it("rejects out-of-range input by reverting to the current page", async () => {
    const { container, liveViewer } = await mountWithViewerReady(<PageIndicator />);
    const input = container.querySelector(".pdfv-page-indicator-input") as HTMLInputElement;
    // total=8, so 99 is out of range. The commit should drop the draft and
    // snap the input back to the live page (still 1 from the initial mount).
    fireEvent.change(input, { target: { value: "99" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(liveViewer()?.currentPageNumber).toBe(1);
    expect(input.value).toBe("1");
    // Negative is also rejected.
    fireEvent.change(input, { target: { value: "-3" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(liveViewer()?.currentPageNumber).toBe(1);
    expect(input.value).toBe("1");
    // Non-numeric is rejected without throwing.
    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(liveViewer()?.currentPageNumber).toBe(1);
    expect(input.value).toBe("1");
  });

  it("read-only variant renders a span instead of an input", async () => {
    const { container } = await mountWithViewerReady(<PageIndicator editable={false} />);
    expect(container.querySelector(".pdfv-page-indicator-input")).toBeNull();
    expect(container.querySelector(".pdfv-page-indicator-value")).toBeInTheDocument();
  });

  it("previous/next buttons jump by one page", async () => {
    const { container, liveViewer } = await mountWithViewerReady(<PageIndicator />);
    const next = container.querySelector(
      '.pdfv-page-indicator button[aria-label="Next page"]',
    ) as HTMLButtonElement;
    await waitFor(() => expect(next.disabled).toBe(false));
    fireEvent.click(next);
    await waitFor(() => expect(liveViewer()?.currentPageNumber).toBe(2));

    const prev = container.querySelector(
      '.pdfv-page-indicator button[aria-label="Previous page"]',
    ) as HTMLButtonElement;
    fireEvent.click(prev);
    await waitFor(() => expect(liveViewer()?.currentPageNumber).toBe(1));
  });

  it("Escape reverts the draft and blurs the input", async () => {
    const { container } = await mountWithViewerReady(<PageIndicator />);
    const input = container.querySelector(".pdfv-page-indicator-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "77" } });
    expect(input.value).toBe("77");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.value).toBe("1");
  });
});
