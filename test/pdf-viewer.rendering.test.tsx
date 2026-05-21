import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Regression test for the Phase 1 "blank viewer" bug:
//
//   `getDocument(url)` resolves *after* `PdfCanvasHost` mounts, so the mount
//   effect that calls `setDocument` originally ran with `pdfDocument === null`
//   and short-circuited. Nothing ever called `setDocument` later, so pdf.js
//   stayed idle and the DOM remained empty.
//
// We assert the post-fix invariant: `setDocument` must be invoked exactly once
// per load with a real `PDFDocumentProxy`-shaped object. Together with the
// existing `onLoadSuccess` assertion this pins down the full success-path
// contract end-to-end (load -> mount host -> hand doc to pdf.js).

const fakeDocument = {
  numPages: 3,
  _url: "/sample.pdf",
  destroy: vi.fn().mockResolvedValue(undefined),
};

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve(fakeDocument),
    destroy: vi.fn().mockResolvedValue(undefined),
  })),
  GlobalWorkerOptions: { workerSrc: "" },
  AnnotationMode: { DISABLE: 0, ENABLE: 1, ENABLE_FORMS: 2 },
  version: "5.7.284",
}));

// `setDocument` is the single side-effect we want to observe. Hoisting the
// spy outside the factory keeps it reachable from the test bodies while still
// satisfying Vitest's "no out-of-scope refs in vi.mock" rule (the factory
// captures the module reference and reads `.setDocumentSpy` lazily).
const setDocumentSpies: ReturnType<typeof vi.fn>[] = [];

vi.mock("pdfjs-dist/web/pdf_viewer.mjs", () => {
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
    setDocument: ReturnType<typeof vi.fn>;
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
      this.setDocument = vi.fn();
      setDocumentSpies.push(this.setDocument);
    }
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfViewer } from "../src";

describe("<PdfViewer /> (rendering pipeline)", () => {
  it("hands the resolved document to pdf.js exactly once via setDocument", async () => {
    setDocumentSpies.length = 0;

    render(<PdfViewer url="/sample.pdf" />);

    // Wait for the document promise + the resulting re-render that mounts the
    // canvas host. `setDocument` should fire as soon as the host's mount
    // effect runs.
    await waitFor(() => {
      const spy = setDocumentSpies[0];
      expect(spy).toBeDefined();
      expect(spy).toHaveBeenCalledTimes(1);
    });

    const spy = setDocumentSpies[0];
    expect(spy).toBeDefined();
    const handedOver = spy?.mock.calls[0]?.[0];
    expect(handedOver).not.toBeNull();
    expect(handedOver).toBe(fakeDocument);
    expect((handedOver as { numPages: number }).numPages).toBe(3);
  });

  it("only mounts the .pdfViewer subtree after the document is ready", async () => {
    setDocumentSpies.length = 0;

    const { container } = render(<PdfViewer url="/sample.pdf" />);

    // The container element exists immediately so layout stays stable, but
    // the inner `.pdfViewer` subtree (pdf.js's render root) must NOT exist
    // until the document resolves — otherwise pdf.js would have been booted
    // with a null document, which is exactly the bug we are guarding against.
    expect(container.querySelector(".pdfv-container")).toBeInTheDocument();
    expect(container.querySelector(".pdfViewer")).toBeNull();

    // `.pdfViewer` being in the DOM proves that React rendered
    // `PdfCanvasHost`, but the `useMountEffect` that constructs the pdf.js
    // viewer (and therefore registers the spy) runs after the commit. We
    // gate the spy assertion on `setDocumentSpies[0]` materialising so this
    // test does not race the effect under parallel-suite load.
    await waitFor(() => {
      expect(container.querySelector(".pdfViewer")).toBeInTheDocument();
      expect(setDocumentSpies[0]).toBeDefined();
    });
    expect(setDocumentSpies[0]).toHaveBeenCalledTimes(1);
  });
});
