import { act, render, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";

import type { PdfViewerHandle } from "../src";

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
  currentScaleValue: string | null;
}

const { viewerInstances } = vi.hoisted(() => {
  return { viewerInstances: [] as FakeViewer[] };
});

vi.mock("../src/lib/pdfjs", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 20,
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
    pagesCount = 20;
    setDocument = vi.fn();
    cleanup = vi.fn();
    private _page = 1;
    private _scale = 1;
    private _scaleValue: string = "auto";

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
      this._scaleValue = String(value);
      this.eventBus.dispatch("scalechanging", { scale: value });
    }

    get currentScaleValue(): string {
      return this._scaleValue;
    }
    set currentScaleValue(value: string) {
      this._scaleValue = value;
      this.eventBus.dispatch("scalechanging", { scale: this._scale, presetValue: value });
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfViewer } from "../src";

describe("<PdfViewer /> — imperative handle", () => {
  it("getCurrentPage / getTotalPages return 0 before the viewer is ready", () => {
    viewerInstances.length = 0;
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url={undefined} />);
    expect(ref.current).not.toBeNull();
    expect(ref.current?.getCurrentPage()).toBe(0);
    expect(ref.current?.getTotalPages()).toBe(0);
  });

  it("goToPage commands the viewer and fires onPageChange", async () => {
    viewerInstances.length = 0;
    const ref = createRef<PdfViewerHandle>();
    const onPageChange = vi.fn();
    render(<PdfViewer ref={ref} url="/sample.pdf" onPageChange={onPageChange} />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");

    act(() => ref.current?.goToPage(11));
    expect(v.currentPageNumber).toBe(11);
    expect(onPageChange).toHaveBeenCalledWith(11);
  });

  it("getCurrentPage and getTotalPages reflect the live viewer state", async () => {
    viewerInstances.length = 0;
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    expect(ref.current?.getTotalPages()).toBe(20);
    expect(ref.current?.getCurrentPage()).toBe(1);

    act(() => ref.current?.goToPage(13));
    expect(ref.current?.getCurrentPage()).toBe(13);
  });

  it("queues goToPage requests made before the viewer is ready", async () => {
    viewerInstances.length = 0;
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);

    // Fire the imperative call immediately — the viewer instance has NOT
    // been created yet because the document promise has not resolved.
    expect(viewerInstances.length).toBe(0);
    act(() => ref.current?.goToPage(15));

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");
    await waitFor(() => expect(v.currentPageNumber).toBe(15));
  });

  it("setZoom writes currentScale; setZoomMode writes currentScaleValue", async () => {
    viewerInstances.length = 0;
    const ref = createRef<PdfViewerHandle>();
    render(<PdfViewer ref={ref} url="/sample.pdf" />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");

    act(() => ref.current?.setZoom(1.5));
    expect(v.currentScale).toBe(1.5);

    act(() => ref.current?.setZoomMode("page-width"));
    expect(v.currentScaleValue).toBe("page-width");

    act(() => ref.current?.setZoomMode("page-actual"));
    expect(v.currentScaleValue).toBe("page-actual");
  });
});
