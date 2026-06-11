import { fireEvent, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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
  AnnotationEditorType: { DISABLE: -1, NONE: 0 },
  version: "5.7.284",
}));

vi.mock("pdfjs-dist/web/pdf_viewer.mjs", () => {
  class FakeEventBus {
    on = vi.fn();
    off = vi.fn();
    dispatch = vi.fn();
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
    currentPageNumber = 1;

    constructor(opts: {
      container: HTMLDivElement;
      viewer: HTMLDivElement;
      eventBus: FakeEventBus;
    }) {
      this.container = opts.container;
      this.viewer = opts.viewer;
      this.eventBus = opts.eventBus;
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfViewer } from "../src";

describe("<PdfViewer /> — onScroll", () => {
  it("forwards container scrollTop on scroll events", async () => {
    const onScroll = vi.fn();
    const { container } = render(<PdfViewer url="/sample.pdf" onScroll={onScroll} />);

    // Wait until the canvas host has mounted — only then is the scroll
    // listener attached. The pre-load busy container has the same
    // `.pdfv-container` class but no listener; selecting too early gives a
    // false negative. The `useMountEffect` that attaches the listener runs
    // after the same commit that paints `.pdfViewer`, so in fast paths the
    // listener is wired by the time the matcher succeeds — but under
    // parallel-test load the effect can lag one tick. The poll below tries
    // scrolling until `onScroll` actually fires, which is the only reliable
    // signal that the listener is live.
    await waitFor(() => {
      expect(container.querySelector(".pdfv-container .pdfViewer")).toBeInTheDocument();
    });

    const host = container.querySelector(".pdfv-container") as HTMLDivElement | null;
    if (!host) throw new Error("expected pdfv-container");

    // jsdom does not run layout, but `scrollTop` is writable on elements.
    Object.defineProperty(host, "scrollTop", { value: 240, writable: true });

    await waitFor(() => {
      fireEvent.scroll(host);
      expect(onScroll).toHaveBeenCalled();
    });
    expect(onScroll).toHaveBeenLastCalledWith(240);
  });
});
