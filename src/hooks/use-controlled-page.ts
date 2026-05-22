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

  // Latest-callback refs let listeners stay subscribed without re-binding.
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const onTotalPagesChangeRef = useRef(onTotalPagesChange);
  onTotalPagesChangeRef.current = onTotalPagesChange;

  useExternalEffect(() => {
    if (!pdfViewer) {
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

    eventBus.on("pagechanging", handlePageChanging);
    eventBus.on("pagesloaded", handlePagesLoaded);

    return () => {
      eventBus.off("pagechanging", handlePageChanging);
      eventBus.off("pagesloaded", handlePagesLoaded);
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
    if (defaultPage != null && defaultPage >= 1) {
      lastDispatchedRef.current = defaultPage;
      pdfViewer.currentPageNumber = defaultPage;
      defaultPageAppliedRef.current = true;
    }
  }, [pdfViewer, defaultPage, currentPage]);

  // Flush imperative requests issued before the viewer existed.
  useExternalEffect(() => {
    if (!pdfViewer) {
      return;
    }
    const pending = pendingGoToPageRef.current;
    if (pending != null) {
      lastDispatchedRef.current = pending;
      pdfViewer.currentPageNumber = pending;
      pendingGoToPageRef.current = undefined;
    }
  }, [pdfViewer]);

  useExternalEffect(() => {
    if (!pdfViewer || currentPage == null || currentPage < 1) {
      return;
    }
    if (currentPage === lastDispatchedRef.current) {
      return;
    }
    lastDispatchedRef.current = currentPage;
    pdfViewer.currentPageNumber = currentPage;
  }, [pdfViewer, currentPage]);

  const goToPage = useCallback(
    (page: number) => {
      if (typeof page !== "number" || page < 1) {
        return;
      }
      if (!pdfViewer) {
        pendingGoToPageRef.current = page;
        return;
      }
      if (page === lastDispatchedRef.current) {
        return;
      }
      lastDispatchedRef.current = page;
      pdfViewer.currentPageNumber = page;
    },
    [pdfViewer],
  );

  const getCurrentPage = useCallback(
    () => (pdfViewer ? pdfViewer.currentPageNumber : 0),
    [pdfViewer],
  );

  const getTotalPages = useCallback(() => (pdfViewer ? pdfViewer.pagesCount : 0), [pdfViewer]);

  return { goToPage, getCurrentPage, getTotalPages };
}
