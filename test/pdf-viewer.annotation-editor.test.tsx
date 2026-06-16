import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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

const constructorOptions: Array<Record<string, unknown>> = [];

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
    eventBus: FakeEventBus;
    pagesCount = 3;
    currentPageNumber = 1;
    setDocument = vi.fn();
    cleanup = vi.fn();

    constructor(
      options: Record<string, unknown> & {
        container: HTMLDivElement;
        viewer: HTMLDivElement;
        eventBus: FakeEventBus;
      },
    ) {
      constructorOptions.push(options);
      this.container = options.container;
      this.viewer = options.viewer;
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
import { AnnotationEditorType } from "../src/lib/pdfjs";

describe("<PdfViewer /> annotation editor", () => {
  // Regression: pdf.js creates an AnnotationEditorUIManager for any mode
  // other than DISABLE (including the default NONE). That manager registers
  // document-level dragover/drop listeners whose handlers iterate a null
  // `#editorTypes`, crashing the host page on any file drag
  // ("TypeError: this[#x] is not iterable"). DISABLE skips the manager.
  it("constructs PDFViewer with annotationEditorMode DISABLE", async () => {
    render(<PdfViewer url="/sample.pdf" />);

    await waitFor(() => expect(constructorOptions).toHaveLength(1));
    expect(constructorOptions[0]?.annotationEditorMode).toBe(AnnotationEditorType.DISABLE);
  });
});
