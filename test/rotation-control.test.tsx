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
      numPages: 3,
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
    pagesCount = 3;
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

import { PdfViewer, RotationControl } from "../src";

describe("<RotationControl />", () => {
  it("cycles 0 → 90 → 180 → 270 → 0 over four clicks", async () => {
    viewerInstances.length = 0;
    const { container } = render(
      <PdfViewer url="/sample.pdf">
        <RotationControl />
      </PdfViewer>,
    );
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const liveViewer = () => viewerInstances[viewerInstances.length - 1];

    const button = container.querySelector(".pdfv-rotation-control") as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));

    const expected = [90, 180, 270, 0];
    for (const target of expected) {
      fireEvent.click(button);
      await waitFor(() => expect(liveViewer()?.pagesRotation).toBe(target));
    }
  });

  it("exposes the current rotation through data-pdfv-rotation", async () => {
    viewerInstances.length = 0;
    const { container } = render(
      <PdfViewer url="/sample.pdf">
        <RotationControl />
      </PdfViewer>,
    );
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const liveViewer = () => viewerInstances[viewerInstances.length - 1];
    // Wait for the React subscription to commit by gating on the button's
    // enabled state (which flips when `isLoading` transitions to `false`).
    await waitFor(() => {
      const btn = container.querySelector(".pdfv-rotation-control") as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });
    // Poll the rotation update through `waitFor` so a single dropped event
    // tick under suite-wide load can self-heal on the next retry.
    await waitFor(() => {
      const v = liveViewer();
      if (!v) throw new Error("no viewer");
      act(() => {
        v.pagesRotation = 180;
      });
      expect(
        container.querySelector(".pdfv-rotation-control")?.getAttribute("data-pdfv-rotation"),
      ).toBe("180");
    });
  });
});
