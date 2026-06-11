import { act, render, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PdfViewerHandle } from "../src";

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
  writes: number[];
}

const { viewerInstances } = vi.hoisted(() => {
  return { viewerInstances: [] as FakeViewer[] };
});

vi.mock("pdfjs-dist", () => ({
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 8,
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
    pagesCount = 8;
    setDocument = vi.fn();
    cleanup = vi.fn();
    writes: number[] = [];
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
      this.writes.push(value);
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

describe("<PdfViewer /> — mixed controlled + imperative mode", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  afterEach(() => {
    if (warnSpy) warnSpy.mockRestore();
  });

  it("logs exactly one dev-mode warning when ref.goToPage is called with currentPage controlled", async () => {
    viewerInstances.length = 0;
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    let refHandle: PdfViewerHandle | null = null;
    function Harness() {
      const ref = useRef<PdfViewerHandle>(null);
      if (ref.current && refHandle !== ref.current) {
        refHandle = ref.current;
      }
      const [page, setPage] = useState(1);
      return <PdfViewer ref={ref} url="/sample.pdf" currentPage={page} onPageChange={setPage} />;
    }
    const { rerender } = render(<Harness />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    rerender(<Harness />);
    await waitFor(() => expect(refHandle).not.toBeNull());

    if (!refHandle) throw new Error("expected handle");
    const handle: PdfViewerHandle = refHandle;

    act(() => handle.goToPage(4));
    act(() => handle.goToPage(6));
    act(() => handle.goToPage(7));

    // Three imperative calls in controlled mode → exactly one warning.
    const callCount = warnSpy.mock.calls.length;
    expect(callCount).toBe(1);
    const firstCall = warnSpy.mock.calls[0];
    expect(firstCall?.[0]).toMatch(/ref\.goToPage/);
  });

  it("does not warn when ref.goToPage is used without currentPage", async () => {
    viewerInstances.length = 0;
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    let refHandle: PdfViewerHandle | null = null;
    function Harness() {
      const ref = useRef<PdfViewerHandle>(null);
      if (ref.current && refHandle !== ref.current) {
        refHandle = ref.current;
      }
      return <PdfViewer ref={ref} url="/sample.pdf" defaultPage={2} />;
    }
    const { rerender } = render(<Harness />);

    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    rerender(<Harness />);
    await waitFor(() => expect(refHandle).not.toBeNull());

    if (!refHandle) throw new Error("expected handle");
    act(() => refHandle?.goToPage(5));
    expect(warnSpy.mock.calls.length).toBe(0);
  });

  it("warns when both defaultPage and currentPage are provided", async () => {
    viewerInstances.length = 0;
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    render(<PdfViewer url="/sample.pdf" defaultPage={2} currentPage={3} />);
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");
    // currentPage takes precedence.
    expect(v.currentPageNumber).toBe(3);
    // Exactly one warn about the dual prop.
    const dualWarn = warnSpy.mock.calls.find(
      (args) =>
        typeof args[0] === "string" && args[0].includes("Both `defaultPage` and `currentPage`"),
    );
    expect(dualWarn).toBeDefined();
  });

  it("does not death-spiral when both controlled prop and imperative API are used", async () => {
    viewerInstances.length = 0;
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    function Harness() {
      const ref = useRef<PdfViewerHandle>(null);
      const [page, setPage] = useState(1);
      return (
        <div>
          <PdfViewer ref={ref} url="/sample.pdf" currentPage={page} onPageChange={setPage} />
          <button type="button" data-testid="jump" onClick={() => ref.current?.goToPage(5)}>
            jump
          </button>
        </div>
      );
    }

    const { getByTestId } = render(<Harness />);
    await waitFor(() => expect(viewerInstances.length).toBeGreaterThan(0));
    const v = viewerInstances[0];
    if (!v) throw new Error("expected a viewer instance");

    const writesBefore = v.writes.length;
    act(() => getByTestId("jump").click());
    // After the jump, parent state is synced via onPageChange → re-render with
    // currentPage=5 → effect must NOT re-write.
    await waitFor(() => expect(v.currentPageNumber).toBe(5));
    // Exactly one new write (the imperative jump). No echo from the prop sync.
    expect(v.writes.length).toBe(writesBefore + 1);
  });
});
