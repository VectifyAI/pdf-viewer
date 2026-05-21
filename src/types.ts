import type { ReactNode, Ref } from "react";

/**
 * Public props for `<PdfViewer />`.
 *
 * P1 surface: `url`, `className`, `renderTextLayer`, `renderAnnotationLayer`,
 * `onLoadSuccess`, `onLoadError`.
 *
 * P2 surface adds three-mode page control (uncontrolled / controlled /
 * imperative) plus a `children` slot for the upcoming `PdfViewer.Toolbar`
 * family (P5). Highlight / coordinate APIs arrive in P3.
 */
export interface PdfViewerProps {
  /** PDF source URL. When `undefined` the viewer renders an empty container. */
  url: string | undefined;

  /** Extra class on the outermost container element. */
  className?: string;

  /** Render the selectable text layer above each page. Default `true`. */
  renderTextLayer?: boolean;

  /** Render the annotation layer (links, forms). Default `false`. */
  renderAnnotationLayer?: boolean;

  /**
   * Initial page on mount (uncontrolled). 1-based. Mutually exclusive with
   * `currentPage`; when both are provided, `currentPage` wins and a dev-mode
   * warning is logged once.
   *
   * Changing `defaultPage` after mount is intentionally a no-op — the prop is
   * only consulted on the first frame where the viewer is available.
   */
  defaultPage?: number;

  /**
   * Controlled current page. Use this for scroll-sync scenarios.
   *
   * The viewer is driven to `currentPage` whenever the prop changes, with
   * loop-back suppression so user-initiated scroll → `onPageChange` →
   * parent `setState` → prop change does not re-issue the write.
   *
   * Mixing `currentPage` with `ref.goToPage(N)` is supported but the parent
   * must keep its `currentPage` state in sync via `onPageChange`. In dev mode
   * the first mixed-mode call logs a one-shot warning.
   */
  currentPage?: number;

  /** Fired when the user scrolls or the controlled page changes. */
  onPageChange?: (page: number) => void;

  /**
   * Fired once per loaded document, after pdf.js dispatches `pagesloaded`.
   * Mirrors what `getTotalPages()` would return at that point.
   */
  onTotalPagesChange?: (total: number) => void;

  /**
   * Fired on every container scroll event with the current `scrollTop` of
   * the viewer container. pdf.js already debounces internal page tracking;
   * this callback fires at native scroll rate, so keep handlers cheap.
   */
  onScroll?: (offset: number) => void;

  /**
   * Fired once when the document has finished loading. `numPages` is the total
   * page count reported by pdf.js.
   */
  onLoadSuccess?: (numPages: number) => void;

  /**
   * Fired when the document fails to download or parse. The error passed in
   * will be a `PdfDownloadError` for HTTP / network failures; other error
   * subtypes arrive in P4.
   */
  onLoadError?: (error: Error) => void;

  /**
   * React 19 ref-as-prop. Forwards to the imperative handle described by
   * {@link PdfViewerHandle}.
   */
  ref?: Ref<PdfViewerHandle>;

  /**
   * Slot for static subcomponents (`PdfViewer.Toolbar`, …). The slot is
   * declared here so P5 can populate it without another type churn; in P2 it
   * is unused and renders as-is below the canvas host.
   */
  children?: ReactNode;
}

/**
 * Imperative handle exposed by `<PdfViewer />` via `ref`.
 *
 * Methods may be called at any time, including before the document has
 * finished loading. `goToPage` queues the request until the viewer is ready;
 * `getCurrentPage` and `getTotalPages` return `0` before the document is
 * available.
 *
 * Highlight / region APIs (`scrollToRegion`, `clearHighlight`) arrive in P3.
 */
export interface PdfViewerHandle {
  /**
   * Jump to the given 1-based page number. Safe to call before the document
   * loads — queued and flushed once the viewer is ready. Calling with a value
   * equal to the current page is a no-op.
   */
  goToPage: (page: number) => void;
  /** Current 1-based page number, or `0` before the viewer is ready. */
  getCurrentPage: () => number;
  /** Total page count, or `0` before the document has loaded. */
  getTotalPages: () => number;
}
