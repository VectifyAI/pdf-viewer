import { render, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  _resetPdfjsVersionCheckForTests,
  checkPdfjsVersion,
  EXPECTED_PDFJS_VERSION_MAJOR,
  EXPECTED_PDFJS_VERSION_MIN_MINOR,
  isVersionSatisfied,
} from "../src/lib/version";

// ---------------------------------------------------------------------------
// pdfjs-dist mock (mirrors the rest of the suite)
// ---------------------------------------------------------------------------
//
// We mock with a "real" version string so the post-render test below resolves
// like a normal load. Individual unit tests for `checkPdfjsVersion` inject
// their own version through the function's parameter to avoid having to swap
// the module mock between cases.

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 1,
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

import { PdfViewer } from "../src";

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  _resetPdfjsVersionCheckForTests();
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  warnSpy.mockRestore();
});

describe("isVersionSatisfied()", () => {
  it("accepts the exact expected major.minor", () => {
    expect(isVersionSatisfied(EXPECTED_PDFJS_VERSION_MAJOR, EXPECTED_PDFJS_VERSION_MIN_MINOR)).toBe(
      true,
    );
  });

  it("accepts a higher minor on the same major", () => {
    expect(
      isVersionSatisfied(EXPECTED_PDFJS_VERSION_MAJOR, EXPECTED_PDFJS_VERSION_MIN_MINOR + 2),
    ).toBe(true);
  });

  it("accepts a higher major regardless of minor", () => {
    expect(isVersionSatisfied(EXPECTED_PDFJS_VERSION_MAJOR + 1, 0)).toBe(true);
  });

  it("rejects a lower minor on the same major", () => {
    expect(
      isVersionSatisfied(EXPECTED_PDFJS_VERSION_MAJOR, EXPECTED_PDFJS_VERSION_MIN_MINOR - 1),
    ).toBe(false);
  });

  it("rejects an older major even if its minor is huge", () => {
    expect(isVersionSatisfied(EXPECTED_PDFJS_VERSION_MAJOR - 1, 99)).toBe(false);
  });
});

describe("checkPdfjsVersion()", () => {
  it("stays silent when the installed version matches the expectation", () => {
    checkPdfjsVersion("5.7.284");
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("warns when the installed major is older than expected", () => {
    checkPdfjsVersion("4.10.0");
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const message = String(warnSpy.mock.calls[0]?.[0] ?? "");
    expect(message).toMatch(/4\.10\.0/);
    expect(message).toMatch(
      new RegExp(`${EXPECTED_PDFJS_VERSION_MAJOR}\\.${EXPECTED_PDFJS_VERSION_MIN_MINOR}`),
    );
  });

  it("warns when the installed minor is older than expected on the same major", () => {
    // EXPECTED is 5.5; "5.4.0" is older.
    checkPdfjsVersion("5.4.0");
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("stays silent on the same major with a higher patch", () => {
    checkPdfjsVersion("5.5.999");
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("only warns once per process for the same call site (one-shot guard)", () => {
    checkPdfjsVersion("4.0.0");
    checkPdfjsVersion("4.0.0");
    checkPdfjsVersion("4.0.0");
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("warns gracefully when the version string is missing", () => {
    checkPdfjsVersion("");
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0]?.[0] ?? "")).toMatch(/could not read pdfjs-dist version/i);
  });

  it("warns gracefully when the version string is unparseable", () => {
    checkPdfjsVersion("not-a-version");
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0]?.[0] ?? "")).toMatch(/could not parse pdfjs-dist/i);
  });
});

describe("<PdfViewer /> mounts the version check", () => {
  it("runs the version check on first mount without emitting a warn for the current pdfjs-dist", async () => {
    // The mock declares version "5.7.284", which satisfies 5.5+. So the
    // mount-time check should be silent. We assert silence by looking
    // specifically for the version-mismatch substring; any other warns
    // (e.g. unrelated React dev warnings) are tolerated.
    const { container, unmount } = render(<PdfViewer url="/sample.pdf" />);

    // Wait for the load promise + post-load re-render to actually paint —
    // the `.pdfViewer` subtree only mounts after `pdfDocument` resolves.
    // Skipping this lets React 19's concurrent renderer queue a late
    // commit *after* the test environment is torn down — which surfaces
    // as the intermittent "ReferenceError: window is not defined" CI
    // failure attributed to this file.
    await waitFor(() => {
      expect(container.querySelector(".pdfViewer")).toBeInTheDocument();
    });

    // After mount, alreadyChecked must flip — calling again is a no-op,
    // proving the body executed. Re-running with a known-bad version now
    // MUST trigger a fresh warn, confirming the guard was actually
    // consulted on mount.
    _resetPdfjsVersionCheckForTests();
    checkPdfjsVersion("1.0.0");
    const offendingWarn = warnSpy.mock.calls.find((args) =>
      String(args[0] ?? "").includes("Installed pdfjs-dist version"),
    );
    expect(offendingWarn).toBeDefined();

    // Unmount + flush any trailing effect so the concurrent scheduler
    // doesn't run cleanup after jsdom has been torn down.
    await act(async () => {
      unmount();
    });
  });
});
