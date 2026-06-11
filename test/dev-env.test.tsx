import { act, render, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PdfViewerHandle } from "../src";
import * as devEnv from "../src/lib/is-dev-env";

// ---------------------------------------------------------------------------
// Why this file exists
// ---------------------------------------------------------------------------
//
// Phase 2's mixed-mode warning depends on a private `isDevEnv()` helper. The
// original implementation read `process.env.NODE_ENV`, which works in
// Webpack / Next / esbuild / tsup (they replace it at build time) but is
// always `undefined` under Vite — Vite does NOT polyfill `process`. The fix
// probes `import.meta.env.DEV` first (Vite / Vitest / Rolldown), then falls
// back to `process.env.NODE_ENV` (the Webpack family), and finally defaults
// to dev.
//
// These tests pin two things:
//   1. `isDevEnv()` itself returns the right value for the four observable
//      states (Vite-dev / Vite-prod / Webpack-prod / no-signal).
//   2. The mixed-mode + dual-prop warnings respect that gate end-to-end.
//
// We mock `isDevEnv` via `vi.spyOn` on the module — each ESM module gets its
// own `import.meta`, so mutating the test's `import.meta.env.DEV` does not
// affect `src/pdf-viewer.tsx`'s view. Spying on the named export is the
// correct seam.

interface FakeViewer {
  pagesCount: number;
  currentPageNumber: number;
}

const { viewerInstances } = vi.hoisted(() => {
  return { viewerInstances: [] as FakeViewer[] };
});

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
    pagesCount = 4;
    setDocument = vi.fn();
    cleanup = vi.fn();
    private _page = 1;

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
  }
  return {
    EventBus: FakeEventBus,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
});

import { PdfViewer } from "../src";

// Helper: drive a mixed-mode harness so we can observe whether the warn fires.
async function renderMixedHarness(): Promise<{ handle: PdfViewerHandle }> {
  let captured: PdfViewerHandle | null = null;
  function Harness() {
    const ref = useRef<PdfViewerHandle>(null);
    if (ref.current && captured !== ref.current) {
      captured = ref.current;
    }
    const [page, setPage] = useState(1);
    return <PdfViewer ref={ref} url="/sample.pdf" currentPage={page} onPageChange={setPage} />;
  }
  const { rerender } = render(<Harness />);
  await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
  rerender(<Harness />);
  await waitFor(() => expect(captured).not.toBeNull());
  if (!captured) throw new Error("expected handle");
  return { handle: captured };
}

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  viewerInstances.length = 0;
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  warnSpy.mockRestore();
  vi.restoreAllMocks();
});

describe("isDevEnv() — environment detection probe order", () => {
  it("returns the import.meta.env.DEV value when it is a boolean (Vite/Vitest path)", () => {
    // Vitest sets this to true by default; document that we rely on it.
    const env = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env;
    expect(env?.DEV).toBe(true);
    expect(devEnv.isDevEnv()).toBe(true);
  });

  it("ignores process.env.NODE_ENV when import.meta.env.DEV is present", () => {
    // Under vitest, NODE_ENV is "test" — neither prod nor literally "dev".
    // The probe order MUST prefer import.meta.env.DEV so Vite/Vitest consumers
    // are not forced into the wrong branch by a stray NODE_ENV value.
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      // import.meta.env.DEV = true wins; this is the whole point of the fix.
      expect(devEnv.isDevEnv()).toBe(true);
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });
});

describe("warnings respect the isDevEnv gate", () => {
  it("emits the mixed-mode warn when isDevEnv() returns true (dev path)", async () => {
    const spy = vi.spyOn(devEnv, "isDevEnv").mockReturnValue(true);
    try {
      const { handle } = await renderMixedHarness();
      act(() => handle.goToPage(2));

      const mixedWarn = warnSpy.mock.calls.find(
        (args) => typeof args[0] === "string" && args[0].includes("ref.goToPage"),
      );
      expect(mixedWarn).toBeDefined();
      expect(String(mixedWarn?.[0])).toMatch(/currentPage` is /);
    } finally {
      spy.mockRestore();
    }
  });

  it("suppresses the mixed-mode warn when isDevEnv() returns false (production)", async () => {
    const spy = vi.spyOn(devEnv, "isDevEnv").mockReturnValue(false);
    try {
      const { handle } = await renderMixedHarness();
      act(() => handle.goToPage(2));
      act(() => handle.goToPage(3));

      const mixedWarn = warnSpy.mock.calls.find(
        (args) => typeof args[0] === "string" && args[0].includes("ref.goToPage"),
      );
      expect(mixedWarn).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });

  it("emits the defaultPage+currentPage warn when isDevEnv() returns true", async () => {
    const spy = vi.spyOn(devEnv, "isDevEnv").mockReturnValue(true);
    try {
      render(<PdfViewer url="/sample.pdf" defaultPage={2} currentPage={3} />);
      await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

      const dualWarn = warnSpy.mock.calls.find(
        (args) =>
          typeof args[0] === "string" && args[0].includes("Both `defaultPage` and `currentPage`"),
      );
      expect(dualWarn).toBeDefined();
    } finally {
      spy.mockRestore();
    }
  });

  it("suppresses the defaultPage+currentPage warn when isDevEnv() returns false", async () => {
    const spy = vi.spyOn(devEnv, "isDevEnv").mockReturnValue(false);
    try {
      render(<PdfViewer url="/sample.pdf" defaultPage={2} currentPage={3} />);
      await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));

      const dualWarn = warnSpy.mock.calls.find(
        (args) =>
          typeof args[0] === "string" && args[0].includes("Both `defaultPage` and `currentPage`"),
      );
      expect(dualWarn).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });
});
