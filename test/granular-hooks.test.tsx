import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";

import { PdfProvider } from "../src/context/pdf-context";
import { createPdfStore } from "../src/context/pdf-store";
import { usePdfPage } from "../src/hooks/use-pdf-page";
import { usePdfRotation } from "../src/hooks/use-pdf-rotation";
import { usePdfZoom } from "../src/hooks/use-pdf-zoom";

/**
 * Verify that the granular hooks isolate rerenders to the fields they
 * subscribe to: changing `zoom` must NOT rerender a component that only
 * reads `usePdfPage()`, and vice versa.
 *
 * The store is driven directly (no real pdf.js viewer) — we attach a stub
 * that exposes the writable properties the store's setters touch.
 */
function makeViewerStub() {
  const handlers: Record<string, Array<(evt: unknown) => void>> = {};
  // biome-ignore lint/suspicious/noExplicitAny: minimal pdf.js viewer surface
  const viewer: any = {
    currentPageNumber: 1,
    pagesCount: 10,
    currentScale: 1,
    pagesRotation: 0,
    eventBus: {
      on(name: string, fn: (evt: unknown) => void) {
        let bucket = handlers[name];
        if (!bucket) {
          bucket = [];
          handlers[name] = bucket;
        }
        bucket.push(fn);
      },
      off(name: string, fn: (evt: unknown) => void) {
        const arr = handlers[name];
        if (!arr) return;
        arr.splice(arr.indexOf(fn), 1);
      },
    },
  };
  return {
    viewer,
    fire(name: string, evt?: unknown) {
      for (const fn of handlers[name] ?? []) fn(evt);
    },
  };
}

function PageProbe({ countRef }: { countRef: { current: number } }) {
  countRef.current += 1;
  const { currentPage } = usePdfPage();
  return <span data-testid="page">{currentPage}</span>;
}

function ZoomProbe({ countRef }: { countRef: { current: number } }) {
  countRef.current += 1;
  const { zoom } = usePdfZoom();
  return <span data-testid="zoom">{zoom}</span>;
}

function RotationProbe({ countRef }: { countRef: { current: number } }) {
  countRef.current += 1;
  const { rotation } = usePdfRotation();
  return <span data-testid="rotation">{rotation}</span>;
}

describe("granular hooks isolate rerenders", () => {
  it("usePdfPage does not rerender on zoom or rotation changes", () => {
    const store = createPdfStore();
    const { viewer, fire } = makeViewerStub();
    store.attachViewer(viewer);

    const pageCount = { current: 0 };
    const zoomCount = { current: 0 };
    const rotationCount = { current: 0 };

    render(
      <PdfProvider value={store}>
        <PageProbe countRef={pageCount} />
        <ZoomProbe countRef={zoomCount} />
        <RotationProbe countRef={rotationCount} />
      </PdfProvider>,
    );

    // Capture the initial render counts after mount.
    const pageInitial = pageCount.current;
    const zoomInitial = zoomCount.current;
    const rotationInitial = rotationCount.current;

    // Fire a zoom change. Only ZoomProbe should rerender.
    act(() => {
      fire("scalechanging", { scale: 1.5 });
    });
    expect(zoomCount.current).toBe(zoomInitial + 1);
    expect(pageCount.current).toBe(pageInitial);
    expect(rotationCount.current).toBe(rotationInitial);

    // Fire a rotation change. Only RotationProbe should rerender.
    act(() => {
      fire("rotationchanging", { pagesRotation: 90 });
    });
    expect(rotationCount.current).toBe(rotationInitial + 1);
    expect(pageCount.current).toBe(pageInitial);
    expect(zoomCount.current).toBe(zoomInitial + 1);

    // Fire a page change. Only PageProbe should rerender.
    act(() => {
      fire("pagechanging", { pageNumber: 5 });
    });
    expect(pageCount.current).toBe(pageInitial + 1);
    expect(zoomCount.current).toBe(zoomInitial + 1);
    expect(rotationCount.current).toBe(rotationInitial + 1);
  });

  it("setPage from one component updates the displayed value in another", () => {
    const store = createPdfStore();
    const { viewer, fire } = makeViewerStub();
    store.attachViewer(viewer);

    function Driver() {
      const { setPage } = usePdfPage();
      const ref = useRef<HTMLButtonElement>(null);
      return (
        <button ref={ref} type="button" data-testid="driver" onClick={() => setPage(4)}>
          set 4
        </button>
      );
    }

    function Reader() {
      const { currentPage } = usePdfPage();
      return <span data-testid="reader">{currentPage}</span>;
    }

    const { getByTestId } = render(
      <PdfProvider value={store}>
        <Driver />
        <Reader />
      </PdfProvider>,
    );

    act(() => {
      getByTestId("driver").click();
      // setPage writes viewer.currentPageNumber synchronously; the store
      // observes pdf.js's `pagechanging` echo, which our stub does not
      // auto-emit. Simulate the echo.
      fire("pagechanging", { pageNumber: 4 });
    });

    expect(getByTestId("reader").textContent).toBe("4");
  });
});
