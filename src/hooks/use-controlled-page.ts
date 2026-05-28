import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { useCallback, useRef } from "react";

import { useExternalEffect } from "./use-external-effect";

interface UseControlledPageOptions {
  pdfViewer: PDFViewer | null;
  /** Drives `pdfViewer.currentPageNumber` with loop-back suppression. */
  currentPage?: number;
  /** Applied once on the first non-null viewer; ignored thereafter. */
  defaultPage?: number;
  onPageChange?: (page: number) => void;
  onTotalPagesChange?: (total: number) => void;
}

export interface ControlledPageController {
  /** Safe before the viewer is ready — queued and flushed on attach. */
  goToPage: (page: number) => void;
  getCurrentPage: () => number;
  getTotalPages: () => number;
}

interface PageChangingEvent {
  pageNumber?: number;
}

/**
 * Bridges controlled/uncontrolled/imperative page props to pdf.js with
 * loop-back suppression.
 *
 * Without suppression, the naive form creates a feedback loop:
 *   user scrolls → pagechanging(N) → setState → prop = N → effect writes
 *   viewer.currentPageNumber = N → pdf.js may re-dispatch → …
 *
 * `lastDispatchedRef` is the dam: every write (event echo, prop sync,
 * imperative jump, default seed) updates it BEFORE touching the viewer;
 * the prop-sync effect bails out when `currentPage === lastDispatched`.
 */
export function useControlledPage(options: UseControlledPageOptions): ControlledPageController {
  const { pdfViewer, currentPage, defaultPage, onPageChange, onTotalPagesChange } = options;

  const lastDispatchedRef = useRef<number | undefined>(undefined);

  // Ref-gated one-shot so StrictMode double-invoke can't apply `defaultPage` twice.
  const defaultPageAppliedRef = useRef(false);

  const pendingGoToPageRef = useRef<number | undefined>(undefined);

  // pdf.js populates `_pages` and dispatches `pagesinit` asynchronously
  // inside `setDocument` — `onViewerReady` (which seeds our `pdfViewer`
  // state) fires BEFORE that. Writing `pdfViewer.currentPageNumber = N`
  // in that window crashes pdf.js: its setter calls `#scrollIntoView`,
  // which destructures `.div` off `getPageView(N - 1)` and explodes when
  // the page view isn't there yet. The ref gates every write so an early
  // `defaultPage` / controlled prop / imperative jump queues and flushes
  // on `pagesinit`.
  const pagesReadyRef = useRef(false);

  // Latest-callback refs let listeners stay subscribed without re-binding.
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const onTotalPagesChangeRef = useRef(onTotalPagesChange);
  onTotalPagesChangeRef.current = onTotalPagesChange;

  // Stable ref so the dispatcher always sees the live viewer without
  // needing to be re-bound on every render (which would force the
  // `useExternalEffect`s below to re-subscribe).
  const pdfViewerRef = useRef<PDFViewer | null>(pdfViewer);
  pdfViewerRef.current = pdfViewer;

  /**
   * Single write path for `currentPageNumber`. Queues until pdf.js is
   * actually ready to scroll, then writes; updating
   * `lastDispatchedRef` is unconditional so the controlled-prop effect's
   * loop-back guard still works while we're queued.
   */
  const dispatchPageRef = useRef<(page: number) => void>(() => {});
  dispatchPageRef.current = (page: number) => {
    lastDispatchedRef.current = page;
    const viewer = pdfViewerRef.current;
    if (!viewer || !pagesReadyRef.current) {
      pendingGoToPageRef.current = page;
      return;
    }
    pendingGoToPageRef.current = undefined;
    viewer.currentPageNumber = page;
  };

  useExternalEffect(() => {
    if (!pdfViewer) {
      pagesReadyRef.current = false;
      return;
    }
    const eventBus = pdfViewer.eventBus;

    const handlePageChanging = (evt: PageChangingEvent) => {
      const pageNumber = evt?.pageNumber;
      if (typeof pageNumber !== "number") {
        return;
      }
      lastDispatchedRef.current = pageNumber;
      onPageChangeRef.current?.(pageNumber);
    };

    const handlePagesLoaded = () => {
      const total = pdfViewer.pagesCount;
      if (typeof total === "number" && total > 0) {
        onTotalPagesChangeRef.current?.(total);
      }
    };

    const flushPending = () => {
      const queued = pendingGoToPageRef.current;
      if (queued == null) return;
      pendingGoToPageRef.current = undefined;
      pdfViewer.currentPageNumber = queued;
    };

    const handlePagesInit = () => {
      pagesReadyRef.current = true;
      flushPending();
    };

    eventBus.on("pagechanging", handlePageChanging);
    eventBus.on("pagesloaded", handlePagesLoaded);
    eventBus.on("pagesinit", handlePagesInit);

    // `pagesinit` may have already fired before this effect registered
    // (pdf.js's async `setDocument` can resolve before React commits).
    // Probe sync: `getPageView(0)` returns the first `PDFPageView` only
    // after `_pages` is populated; fall back to `pagesCount > 0` for test
    // doubles that don't implement `getPageView`.
    if (probePagesReady(pdfViewer)) {
      pagesReadyRef.current = true;
      flushPending();
    }

    return () => {
      pagesReadyRef.current = false;
      eventBus.off("pagechanging", handlePageChanging);
      eventBus.off("pagesloaded", handlePagesLoaded);
      eventBus.off("pagesinit", handlePagesInit);
    };
  }, [pdfViewer]);

  useExternalEffect(() => {
    if (!pdfViewer || defaultPageAppliedRef.current) {
      return;
    }
    if (currentPage != null) {
      // Controlled mode shadows defaultPage by design.
      defaultPageAppliedRef.current = true;
      return;
    }
    if (defaultPage != null && Number.isInteger(defaultPage) && defaultPage >= 1) {
      defaultPageAppliedRef.current = true;
      dispatchPageRef.current(defaultPage);
    }
  }, [pdfViewer, defaultPage, currentPage]);

  useExternalEffect(() => {
    if (!pdfViewer || currentPage == null || !Number.isInteger(currentPage) || currentPage < 1) {
      return;
    }
    if (currentPage === lastDispatchedRef.current) {
      return;
    }
    dispatchPageRef.current(currentPage);
  }, [pdfViewer, currentPage]);

  const goToPage = useCallback((page: number) => {
    if (!Number.isInteger(page) || page < 1) {
      return;
    }
    if (page === lastDispatchedRef.current) {
      return;
    }
    dispatchPageRef.current(page);
  }, []);

  const getCurrentPage = useCallback(
    () => (pdfViewer ? pdfViewer.currentPageNumber : 0),
    [pdfViewer],
  );

  const getTotalPages = useCallback(() => (pdfViewer ? pdfViewer.pagesCount : 0), [pdfViewer]);

  return { goToPage, getCurrentPage, getTotalPages };
}

function probePagesReady(viewer: PDFViewer): boolean {
  // Tests with minimal mocks may omit `getPageView`; treat a populated
  // `pagesCount` as the next-best ready signal there.
  const getPageView = (viewer as unknown as { getPageView?: (index: number) => unknown })
    .getPageView;
  if (typeof getPageView !== "function") {
    return (viewer.pagesCount ?? 0) > 0;
  }
  try {
    return Boolean(getPageView.call(viewer, 0));
  } catch {
    return false;
  }
}
