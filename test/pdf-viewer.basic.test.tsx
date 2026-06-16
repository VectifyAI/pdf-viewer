import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// jsdom has no Canvas / Worker, so we mock the full pdf.js surface used by
// `<PdfViewer />`. The component contract under test is:
// 1. `getDocument(url).promise` is awaited
// 2. on success `onLoadSuccess(numPages)` is invoked
// 3. the resolved document is handed to `pdfViewer.setDocument`
vi.mock("../src/lib/pdfjs", () => ({
  getDocument: vi.fn((url: string) => {
    const document = {
      numPages: 3,
      _url: url,
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    return {
      promise: Promise.resolve(document),
      destroy: vi.fn().mockResolvedValue(undefined),
    };
  }),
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
    pagesCount = 3;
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

import { PdfViewer } from "../src";

describe("<PdfViewer /> (success path)", () => {
  it("calls onLoadSuccess with the numPages from the resolved document", async () => {
    const onLoadSuccess = vi.fn();
    const onLoadError = vi.fn();

    render(<PdfViewer url="/sample.pdf" onLoadSuccess={onLoadSuccess} onLoadError={onLoadError} />);

    await waitFor(() => expect(onLoadSuccess).toHaveBeenCalledTimes(1));
    expect(onLoadSuccess).toHaveBeenCalledWith(3);
    expect(onLoadError).not.toHaveBeenCalled();
  });

  it("renders the container DOM scaffolding for pdf.js to attach to", async () => {
    const { container } = render(<PdfViewer url="/sample.pdf" />);
    // The outer container is stable across the load lifecycle.
    const host = container.querySelector(".pdfv-container");
    expect(host).toBeInTheDocument();
    // The inner `.pdfViewer` element only appears once the document has
    // resolved — the viewer is intentionally deferred so pdf.js never boots
    // with a null document (see `test/pdf-viewer.rendering.test.tsx`).
    await waitFor(() => {
      expect(container.querySelector(".pdfv-container .pdfViewer")).toBeInTheDocument();
    });
  });

  it("renders an empty container when url is undefined", () => {
    const onLoadSuccess = vi.fn();
    const { container } = render(<PdfViewer url={undefined} onLoadSuccess={onLoadSuccess} />);
    expect(container.querySelector(".pdfv-container")).toBeInTheDocument();
    // No nested `.pdfViewer` and no callback should fire.
    expect(container.querySelector(".pdfViewer")).toBeNull();
    expect(onLoadSuccess).not.toHaveBeenCalled();
  });
});
