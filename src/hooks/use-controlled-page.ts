import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { useCallback, useRef } from "react";

import { useExternalEffect } from "./use-external-effect";

interface UseControlledPageOptions {
  /**
   * The pdf.js viewer instance, or `null` while the document is still loading.
   * The hook waits until the instance is real before performing any work.
   */
  pdfViewer: PDFViewer | null;
  /**
   * Controlled current page. When provided, prop changes are mapped to
   * `pdfViewer.currentPageNumber = currentPage`, with loop-back suppression
   * (see `lastDispatchedRef`).
   */
  currentPage?: number;
  /**
   * Mount-time initial page. Only consulted on the first effective viewer
   * instance; subsequent changes are ignored.
   */
  defaultPage?: number;
  /**
   * Fired when the viewer dispatches a `pagechanging` event — either because
   * the user scrolled, or because we just commanded a jump that pdf.js then
   * confirmed. The host application is responsible for keeping its
   * `currentPage` state in sync if it is also controlling the viewer.
   */
  onPageChange?: (page: number) => void;
  /**
   * Fired exactly once per loaded document, after `pagesloaded`. Useful for
   * surfacing `getTotalPages()`-equivalent information through props without
   * the consumer having to reach for `onLoadSuccess`.
   */
  onTotalPagesChange?: (total: number) => void;
}

/**
 * Return value of {@link useControlledPage}.
 *
 * The hook owns the loop-back suppression state so the imperative handle can
 * route its own `goToPage` calls through the same channel — that way a
 * `ref.goToPage(N)` followed by the viewer's confirmation `pagechanging`
 * event does not race with a controlled `currentPage` prop.
 */
export interface ControlledPageController {
  /**
   * Imperative jump. Safe to call before the viewer is ready — the request is
   * queued and flushed once `pdfViewer` becomes non-null.
   *
   * Updates `lastDispatched` so the resulting `pagechanging` echo is recognized
   * as our own work and not surfaced as a redundant `onPageChange` storm.
   */
  goToPage: (page: number) => void;
  /**
   * Current page reported by the viewer, or `0` if the viewer has not booted
   * yet. Reads `pdfViewer.currentPageNumber` directly — no cached copy.
   */
  getCurrentPage: () => number;
  /**
   * Total pages reported by the viewer, or `0` if the viewer has not booted
   * yet. Reads `pdfViewer.pagesCount` directly.
   */
  getTotalPages: () => number;
}

interface PageChangingEvent {
  pageNumber?: number;
}

/**
 * Bridges React's controlled / uncontrolled page props to a pdf.js `PDFViewer`
 * instance with loop-back suppression.
 *
 * ## Why a dedicated hook
 * The naive form — `useEffect(() => { viewer.currentPageNumber = page }, [page])`
 * paired with `eventBus.on("pagechanging", evt => setPage(evt.pageNumber))` —
 * forms a feedback loop:
 *
 *   user scrolls → pdf.js dispatch pagechanging(N)
 *     → setPage(N) → currentPage prop = N
 *     → effect commands viewer.currentPageNumber = N
 *     → pdf.js may dispatch pagechanging(N) again
 *     → setPage(N) → …
 *
 * Even if pdf.js short-circuits same-value writes (it usually does), some
 * pdf.js paths re-dispatch when the rendering queue advances, so we must
 * not depend on that. The fix is a `lastDispatched` ref:
 *
 *   - eventBus listener stores `evt.pageNumber` into `lastDispatched.current`
 *     **before** invoking `onPageChange`.
 *   - prop-driven sync compares `currentPage === lastDispatched.current`; if
 *     equal, skip the assignment entirely. The effect still re-runs, but the
 *     mutation is suppressed.
 *   - explicit `goToPage(N)` also updates `lastDispatched` so the echo from
 *     pdf.js is recognized.
 *
 * The net result is a converging system: any external page change reaches
 * the viewer at most once per distinct value, and any viewer-originated
 * change reaches the host's `onPageChange` at most once.
 *
 * ## defaultPage semantics
 * `defaultPage` is consulted exactly once, on the first frame where
 * `pdfViewer` is non-null AND `currentPage` is undefined. Re-mounting the
 * viewer (via the parent's `key` strategy) re-arms the gate; changing
 * `defaultPage` while mounted is intentionally a no-op (the prop is
 * documented as "initial page" — see `PdfViewerProps`).
 */
export function useControlledPage(options: UseControlledPageOptions): ControlledPageController {
  const { pdfViewer, currentPage, defaultPage, onPageChange, onTotalPagesChange } = options;

  // Most recent page value either dispatched by the viewer or commanded by us.
  // Drives loop-back suppression in the prop-sync effect.
  const lastDispatchedRef = useRef<number | undefined>(undefined);

  // Gates the one-shot `defaultPage` application. Lives in a ref so a re-run
  // of the same effect (e.g. StrictMode double-invoke) cannot apply it twice.
  const defaultPageAppliedRef = useRef(false);

  // Pending imperative requests issued before the viewer was ready.
  const pendingGoToPageRef = useRef<number | undefined>(undefined);

  // Stable refs for the latest callbacks — listeners stay registered for the
  // viewer's lifetime, but we want them to call the most recent callback
  // closures without re-subscribing.
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const onTotalPagesChangeRef = useRef(onTotalPagesChange);
  onTotalPagesChangeRef.current = onTotalPagesChange;

  // 1. Subscribe to pdf.js eventBus once per viewer instance.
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

  // 2. Apply `defaultPage` once the viewer is ready, only if not controlled.
  useExternalEffect(() => {
    if (!pdfViewer) {
      return;
    }
    if (defaultPageAppliedRef.current) {
      return;
    }
    if (currentPage != null) {
      // Controlled mode takes precedence; defaultPage is shadowed by design.
      defaultPageAppliedRef.current = true;
      return;
    }
    if (defaultPage != null && defaultPage >= 1) {
      lastDispatchedRef.current = defaultPage;
      pdfViewer.currentPageNumber = defaultPage;
      defaultPageAppliedRef.current = true;
    }
    // If both currentPage and defaultPage are absent, leave the viewer at
    // its natural page-1 start.
  }, [pdfViewer, defaultPage, currentPage]);

  // 3. Flush any pending imperative goToPage requests once the viewer arrives.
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

  // 4. Drive viewer from controlled `currentPage` prop, with loop-back guard.
  useExternalEffect(() => {
    if (!pdfViewer) {
      return;
    }
    if (currentPage == null) {
      return;
    }
    if (currentPage < 1) {
      return;
    }
    if (currentPage === lastDispatchedRef.current) {
      // Either pdf.js just told us we are on this page, or we just commanded
      // a jump to this same page — either way, do not re-issue the write.
      // This is the dam that breaks the dispatch → setState → dispatch loop.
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
        // Same page; pdf.js will be a no-op anyway but keep our suppression
        // bookkeeping accurate.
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
