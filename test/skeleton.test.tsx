import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom timers + fake mode let us prove the 100ms gate fires (and that
// `delayMs={0}` short-circuits it).
vi.mock("pdfjs-dist", () => {
  let resolver: (doc: unknown) => void = () => {};
  const docPromise = new Promise<unknown>((resolve) => {
    resolver = resolve;
  });
  return {
    getDocument: vi.fn(() => ({
      promise: docPromise,
      destroy: vi.fn().mockResolvedValue(undefined),
    })),
    GlobalWorkerOptions: { workerSrc: "" },
    AnnotationMode: { DISABLE: 0, ENABLE: 1, ENABLE_FORMS: 2 },
    version: "5.7.284",
    // Test hook exposed via the mock — lets the suite resolve the document
    // promise on demand so we can observe the skeleton -> loaded transition.
    __resolveDocument: () => {
      resolver({
        numPages: 1,
        destroy: vi.fn().mockResolvedValue(undefined),
      });
    },
  };
});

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
    pagesCount = 1;
    currentPageNumber = 1;
    setDocument = vi.fn();
    cleanup = vi.fn();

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

import { PdfSkeleton, PdfViewer } from "../src";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("<PdfSkeleton />", () => {
  it("renders nothing until delayMs has elapsed", () => {
    const { container } = render(<PdfSkeleton delayMs={100} />);
    // Container exists immediately so the viewport does not collapse, but no
    // page placeholders are inside it yet.
    const host = container.querySelector(".pdfv-skeleton");
    expect(host).toBeInTheDocument();
    expect(host?.getAttribute("data-pdfv-skeleton-visible")).toBe("false");
    expect(container.querySelector(".pdfv-skeleton-page")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(
      container.querySelector(".pdfv-skeleton")?.getAttribute("data-pdfv-skeleton-visible"),
    ).toBe("true");
    expect(container.querySelectorAll(".pdfv-skeleton-page").length).toBe(1);
  });

  it("renders synchronously when delayMs is 0", () => {
    const { container } = render(<PdfSkeleton delayMs={0} />);
    const host = container.querySelector(".pdfv-skeleton");
    expect(host?.getAttribute("data-pdfv-skeleton-visible")).toBe("true");
    expect(container.querySelectorAll(".pdfv-skeleton-page").length).toBe(1);
  });

  it("respects the `count` prop", () => {
    const { container } = render(<PdfSkeleton count={5} delayMs={0} />);
    expect(container.querySelectorAll(".pdfv-skeleton-page").length).toBe(5);
  });

  it("falls back to a single page when count is invalid", () => {
    const { container } = render(<PdfSkeleton count={0} delayMs={0} />);
    expect(container.querySelectorAll(".pdfv-skeleton-page").length).toBe(1);
  });

  it("forwards className to the outer container", () => {
    const { container } = render(<PdfSkeleton className="custom" delayMs={0} />);
    const host = container.querySelector(".pdfv-skeleton");
    expect(host?.className).toContain("custom");
  });
});

describe("<PdfViewer /> default-skeleton lifecycle", () => {
  it("renders the skeleton while the document is in flight and removes it after load", async () => {
    const { container } = render(<PdfViewer url="/sample.pdf" />);

    // Skeleton container present pre-load. The skeleton itself only paints
    // its page placeholders after 100ms — that's the delayed-mount gate.
    expect(container.querySelector(".pdfv-skeleton")).toBeInTheDocument();

    // Advance past the gate so the skeleton actually shows its content.
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(
      container.querySelector(".pdfv-skeleton")?.getAttribute("data-pdfv-skeleton-visible"),
    ).toBe("true");

    // Resolve the deferred pdfjs document. Switch back to real timers so the
    // microtask queue can drain and React can commit the post-load tree.
    const pdfjs = (await import("pdfjs-dist")) as unknown as {
      __resolveDocument: () => void;
    };
    vi.useRealTimers();
    await act(async () => {
      pdfjs.__resolveDocument();
      // Give the promise chain + commit a tick to settle.
      await Promise.resolve();
    });

    await waitFor(() => {
      // Once the doc is ready, the canvas host mounts and the skeleton is
      // replaced.
      expect(container.querySelector(".pdfv-skeleton")).toBeNull();
      expect(container.querySelector(".pdfv-container .pdfViewer")).toBeInTheDocument();
    });
  });
});

describe("<PdfViewer /> custom-loading override", () => {
  it("renders children in place of the default skeleton while loading", () => {
    const { container, getByTestId } = render(
      <PdfViewer url="/sample.pdf">
        <div data-testid="custom-loader">Loading PDF…</div>
      </PdfViewer>,
    );
    expect(getByTestId("custom-loader")).toBeInTheDocument();
    expect(container.querySelector(".pdfv-skeleton")).toBeNull();
  });
});
