import { act, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/pdfjs", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({ numPages: 3, destroy: vi.fn().mockResolvedValue(undefined) }),
    destroy: vi.fn().mockResolvedValue(undefined),
  })),
  GlobalWorkerOptions: { workerSrc: "" },
  AnnotationMode: { DISABLE: 0, ENABLE: 1, ENABLE_FORMS: 2 },
  AnnotationEditorType: { DISABLE: -1, NONE: 0 },
  version: "5.7.284",
}));

// As pdf.js does it: `setDocument` adds the pages later, once it has read the first one and if the
// document is still its own; only another `setDocument` takes them out, not `cleanup`.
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
    viewer: HTMLDivElement;
    eventBus: FakeEventBus;
    pagesCount = 3;
    currentPageNumber = 1;
    pdfDocument: { numPages: number } | null = null;
    cleanup = vi.fn();

    constructor(options: { viewer: HTMLDivElement; eventBus: FakeEventBus }) {
      this.viewer = options.viewer;
      this.eventBus = options.eventBus;
    }

    setDocument(pdfDocument: { numPages: number } | null) {
      if (this.pdfDocument) this.viewer.textContent = "";
      this.pdfDocument = pdfDocument;
      if (!pdfDocument) return;
      setTimeout(() => {
        if (pdfDocument !== this.pdfDocument) return;
        for (let number = 1; number <= pdfDocument.numPages; number++) {
          const page = document.createElement("div");
          page.className = "page";
          page.dataset.pageNumber = String(number);
          this.viewer.append(page);
        }
      });
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfViewer } from "../src";

describe("<PdfViewer /> under StrictMode", () => {
  it("holds each page once", async () => {
    const { container } = render(
      <StrictMode>
        <PdfViewer url="/sample.pdf" />
      </StrictMode>,
    );
    await waitFor(() => expect(container.querySelector(".page")).toBeInTheDocument());
    // Until every viewer that was set up has added its pages.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    const pages = [...container.querySelectorAll<HTMLElement>(".page")];
    expect(pages.map((page) => page.dataset.pageNumber)).toEqual(["1", "2", "3"]);
  });
});
