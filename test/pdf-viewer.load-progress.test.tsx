import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LoadProgress } from "../src/context/pdf-store";

/**
 * Regression tests for the load-progress throttle (PAGEINDEX-CHAT-15E).
 *
 * pdf.js fires `onProgress` once per network chunk — hundreds of worker
 * messages within a few milliseconds on fast connections. Before the
 * throttle, every message produced a synchronous store notification and
 * React tripped "Maximum update depth exceeded". The contract under test:
 *
 * 1. The first event notifies immediately (leading edge).
 * 2. A burst inside the window produces NO extra rerenders; the window
 *    close flushes one trailing notification with the latest value.
 * 3. Document resolution flushes the final pending value before
 *    `isLoading` flips.
 * 4. Unmount clears the pending flush timer.
 */

interface ProgressData {
  loaded: number;
  total: number;
}

interface MockTask {
  promise: Promise<unknown>;
  destroy: ReturnType<typeof vi.fn>;
  onProgress: ((data: ProgressData) => void) | null;
  resolve: (doc: unknown) => void;
  reject: (err: unknown) => void;
}

const mockTasks = vi.hoisted(() => [] as MockTask[]);

vi.mock("../src/lib/pdfjs", () => ({
  getDocument: vi.fn(() => {
    let resolveFn: (doc: unknown) => void = () => {};
    let rejectFn: (err: unknown) => void = () => {};
    const promise = new Promise((res, rej) => {
      resolveFn = res;
      rejectFn = rej;
    });
    const task: MockTask = {
      promise,
      destroy: vi.fn().mockResolvedValue(undefined),
      onProgress: null,
      resolve: resolveFn,
      reject: rejectFn,
    };
    mockTasks.push(task);
    return task;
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

import { PdfViewer, usePdfLoadProgress } from "../src";

const progressLog: Array<LoadProgress | null> = [];

function ProgressProbe(): null {
  progressLog.push(usePdfLoadProgress());
  return null;
}

/** Values the probe has seen, with consecutive duplicates collapsed. */
function distinctProgress(): Array<LoadProgress | null> {
  return progressLog.filter(
    (value, i) => i === 0 || JSON.stringify(value) !== JSON.stringify(progressLog[i - 1]),
  );
}

function fireProgress(data: ProgressData): void {
  const task = mockTasks.at(-1);
  if (!task?.onProgress) {
    throw new Error("onProgress was not assigned by the component");
  }
  const fire = task.onProgress;
  act(() => {
    fire(data);
  });
}

describe("<PdfViewer /> load-progress throttling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockTasks.length = 0;
    progressLog.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("notifies the first progress event immediately (leading edge)", () => {
    render(
      <PdfViewer url="/sample.pdf">
        <ProgressProbe />
      </PdfViewer>,
    );

    fireProgress({ loaded: 10, total: 100 });

    expect(distinctProgress()).toEqual([null, { loaded: 10, total: 100 }]);
  });

  it("collapses a same-window burst into one trailing flush with the latest value", () => {
    render(
      <PdfViewer url="/sample.pdf">
        <ProgressProbe />
      </PdfViewer>,
    );

    fireProgress({ loaded: 1, total: 500 });
    const rendersAfterLeading = progressLog.length;

    // Simulate a worker-message burst: hundreds of chunks inside the window.
    for (let i = 2; i <= 200; i++) {
      fireProgress({ loaded: i, total: 500 });
    }

    // The burst itself must not rerender subscribers at all.
    expect(progressLog.length).toBe(rendersAfterLeading);

    act(() => {
      vi.advanceTimersByTime(150);
    });

    expect(distinctProgress()).toEqual([
      null,
      { loaded: 1, total: 500 },
      { loaded: 200, total: 500 },
    ]);
  });

  it("notifies again on the leading edge once the window has passed", () => {
    render(
      <PdfViewer url="/sample.pdf">
        <ProgressProbe />
      </PdfViewer>,
    );

    fireProgress({ loaded: 10, total: 100 });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    fireProgress({ loaded: 90, total: 100 });

    expect(distinctProgress()).toEqual([
      null,
      { loaded: 10, total: 100 },
      { loaded: 90, total: 100 },
    ]);
  });

  it("flushes the pending value when the document resolves, without waiting for the timer", async () => {
    render(
      <PdfViewer url="/sample.pdf">
        <ProgressProbe />
      </PdfViewer>,
    );

    fireProgress({ loaded: 50, total: 100 });
    fireProgress({ loaded: 100, total: 100 }); // held as pending

    const doc = {
      numPages: 3,
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    await act(async () => {
      mockTasks.at(-1)?.resolve(doc);
      await Promise.resolve();
    });

    expect(distinctProgress()).toEqual([
      null,
      { loaded: 50, total: 100 },
      { loaded: 100, total: 100 },
    ]);
    // The flush consumed the pending timer — nothing left to fire.
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the pending flush timer on unmount", () => {
    const { unmount } = render(
      <PdfViewer url="/sample.pdf">
        <ProgressProbe />
      </PdfViewer>,
    );

    fireProgress({ loaded: 10, total: 100 });
    fireProgress({ loaded: 20, total: 100 }); // held as pending
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
