import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Simulate pdf.js raising its standard `MissingPDFException` for 404 URLs. The
// component must surface this through `onLoadError` wrapped in a
// `PdfDownloadError`.
class MissingPDFException extends Error {
  override name = "MissingPDFException";
}

vi.mock("../src/lib/pdfjs", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.reject(new MissingPDFException("Missing PDF (404)")),
    destroy: vi.fn().mockResolvedValue(undefined),
  })),
  GlobalWorkerOptions: { workerSrc: "" },
  AnnotationMode: { DISABLE: 0, ENABLE: 1, ENABLE_FORMS: 2 },
  AnnotationEditorType: { DISABLE: -1, NONE: 0 },
  version: "5.7.284",
}));

vi.mock("../src/lib/pdfjs-viewer", () => {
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
    pagesCount = 0;
    currentPageNumber = 1;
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
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfDownloadError, PdfViewer, usePdfDocument } from "../src";

function LoadingProbe({ onValue }: { onValue: (isLoading: boolean) => void }) {
  const { isLoading } = usePdfDocument();
  onValue(isLoading);
  return null;
}

describe("<PdfViewer /> (failure path)", () => {
  it("invokes onLoadError with a PdfDownloadError when getDocument rejects", async () => {
    const onLoadSuccess = vi.fn();
    const onLoadError = vi.fn();

    render(
      <PdfViewer
        url="/does-not-exist.pdf"
        onLoadSuccess={onLoadSuccess}
        onLoadError={onLoadError}
      />,
    );

    await waitFor(() => expect(onLoadError).toHaveBeenCalledTimes(1));
    expect(onLoadSuccess).not.toHaveBeenCalled();

    const firstCall = onLoadError.mock.calls[0];
    expect(firstCall).toBeDefined();
    const error = firstCall?.[0] as Error;
    expect(error).toBeInstanceOf(PdfDownloadError);
    expect((error as PdfDownloadError).url).toBe("/does-not-exist.pdf");
  });

  it("flips isLoading to false after getDocument rejects", async () => {
    let latest: boolean | null = null;
    render(
      <PdfViewer url="/does-not-exist.pdf" onLoadError={vi.fn()}>
        <LoadingProbe onValue={(v) => (latest = v)} />
      </PdfViewer>,
    );
    await waitFor(() => expect(latest).toBe(false));
  });
});
