import type { ReactNode, Ref } from "react";

/**
 * Normalized bounding box used for block-level highlights.
 *
 * - Each component is an integer in `[0, 1000]`.
 * - Origin is the page's **top-left** corner. `y` axis points **down** —
 *   identical to CSS, opposite to PDF user space (which is bottom-left,
 *   `y` up).
 * - The box is single-page. Multi-page regions must be expressed as a list of
 *   `(page, bbox)` pairs by the caller.
 *
 * The unit is fixed by this type — there is no runtime flag selecting between
 * PDF user space and viewport space (a reference deliberately avoided in
 * § 3.5 of the design doc to escape the `usePdfCoordinates` pitfall).
 */
export type BBox = [x0: number, y0: number, x1: number, y1: number];

/**
 * A block of text on a single PDF page produced by an upstream layout
 * extractor (e.g. PageIndex). The viewer treats `text` as advisory metadata;
 * only `bbox` and `page` participate in the highlight pipeline.
 */
export interface PdfTextBlock {
  block_id: string;
  bbox: BBox;
  text?: string;
}

/**
 * Public props for `<PdfViewer />`.
 *
 * P1 surface: `url`, `className`, `renderTextLayer`, `renderAnnotationLayer`,
 * `onLoadSuccess`, `onLoadError`.
 *
 * P2 surface adds three-mode page control (uncontrolled / controlled /
 * imperative) plus a `children` slot for the upcoming `PdfViewer.Toolbar`
 * family (P5). P3 adds the {@link BBox} highlight contract through the
 * imperative handle ({@link PdfViewerHandle.scrollToRegion} /
 * {@link PdfViewerHandle.clearHighlight}); no new props are introduced.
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
   * is one of the typed subclasses from `lib/errors.ts`:
   *
   *   - `PdfDownloadError` — HTTP 4xx/5xx, missing file, generic fetch
   *     failure.
   *   - `PdfDecodeError` — bytes were retrieved but pdf.js failed to parse
   *     them.
   *   - `PdfCorsError` — the browser blocked the cross-origin fetch.
   *
   * Consumers can branch on `instanceof` to differentiate; the raw upstream
   * error is preserved as `.cause`.
   */
  onLoadError?: (error: Error) => void;

  /**
   * React 19 ref-as-prop. Forwards to the imperative handle described by
   * {@link PdfViewerHandle}.
   */
  ref?: Ref<PdfViewerHandle>;

  /**
   * Default for {@link ScrollToRegionOptions.autoFadeAfterMs}. Set to a
   * positive number to make every `scrollToRegion` highlight auto-fade after
   * that many milliseconds. `undefined` (default) keeps the highlight
   * visible until the next `scrollToRegion` or `clearHighlight()`.
   */
  highlightAutoFadeMs?: number;

  /**
   * Default for {@link ScrollToRegionOptions.fadeDurationMs}. CSS transition
   * length used during the fade-out. Default: `1000` ms.
   */
  highlightFadeDurationMs?: number;

  /**
   * Default for {@link ScrollToRegionOptions.topOffset}. Extra CSS pixels of
   * space reserved between the viewport's top edge and the highlight, so a
   * sticky toolbar or header doesn't occlude the landing position.
   * Default: `0`. When both this and `highlightTopOffsetRatio` are set,
   * `highlightTopOffset` wins (px is more explicit than ratio).
   */
  highlightTopOffset?: number;

  /**
   * Default for {@link ScrollToRegionOptions.topOffsetRatio}. Fraction of the
   * viewer container's client height to reserve above the highlight — useful
   * when the container is resizable and a fixed pixel offset would land the
   * highlight too high (or too low) at extreme sizes. E.g. `1 / 3` keeps the
   * highlight ~1/3 of the viewport down from the top. Default: `undefined`.
   */
  highlightTopOffsetRatio?: number;

  /**
   * Override the visual representation of the active highlight.
   *
   * When omitted, the viewer renders the default `.pdfv-highlight` div
   * (positioned + styled by `src/styles.css` and the
   * `--pdfv-highlight-color` CSS variable). When provided, the returned
   * node is portalled into the same target with the same positioning props
   * — the consumer decides the DOM and visual style.
   *
   * Return `null` to suppress the visual entirely (useful when the consumer
   * owns the highlight DOM through a sibling portal driven by the live
   * `scrollToRegion` call's `bbox`).
   */
  renderHighlight?: (info: HighlightRenderInfo) => ReactNode;

  /**
   * Slot for arbitrary consumer UI rendered inside the viewer container.
   *
   * Once the document has loaded, `children` is rendered as a sibling of
   * the canvas — consumers typically place their own toolbars, sidebars,
   * floating controls here (all of which can read state through the
   * granular hooks). **Before** the document has loaded, `children` is the
   * loading-state slot: whatever node is provided is shown until the
   * document resolves. When `children` is omitted during loading the viewer
   * renders an empty `aria-busy` container.
   */
  children?: ReactNode;
}

/**
 * Information passed to {@link PdfViewerProps.renderHighlight} when the
 * viewer needs to paint the active highlight.
 *
 * `rect` is in CSS pixels relative to the portal target's content frame —
 * apply it as `position: absolute; left/top/width/height` (with no extra
 * transform) on the returned node to land in the same place as the default
 * `.pdfv-highlight` div would.
 *
 * `fading` and `fadeDurationMs` are forwarded so consumers can replicate
 * the built-in fade behaviour (`opacity` + `transition`) or substitute a
 * different animation strategy.
 */
export interface HighlightRenderInfo {
  /** 1-based page number this highlight lives on. */
  page: number;
  /** Original normalized bbox passed to `scrollToRegion`. */
  bbox: BBox;
  /** Position in portal-target content coordinates (CSS pixels). */
  rect: { left: number; top: number; width: number; height: number };
  /**
   * `true` after the auto-fade timer fires. The consumer is responsible for
   * the visual fade (e.g. by transitioning `opacity` to 0); the viewer
   * tears the overlay down `fadeDurationMs` after `fading` flips.
   */
  fading: boolean;
  /** Duration (ms) of the fade window. Matches the consumer-side prop. */
  fadeDurationMs: number;
}

/**
 * Imperative handle exposed by `<PdfViewer />` via `ref`.
 *
 * Methods may be called at any time, including before the document has
 * finished loading. `goToPage` queues the request until the viewer is ready;
 * `getCurrentPage` and `getTotalPages` return `0` before the document is
 * available.
 *
 * Highlight methods follow the same "safe before load" contract:
 * `scrollToRegion` is a no-op when the viewer is not ready;
 * `clearHighlight` is always safe.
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

  /**
   * Scroll the viewer so that the given normalized `bbox` on `page` (1-based)
   * is in view, then render a single overlay over that region. The overlay
   * replaces any previously-active highlight; the viewer holds at most one
   * highlight at a time.
   *
   * `options` (per-call) overrides any matching `<PdfViewer highlight…>`
   * default; unspecified fields fall back to the prop and finally the
   * built-in default.
   *
   * @remarks
   * Vertical anchor is the bbox's vertical midpoint so the highlight does not
   * get clipped by the viewport's top edge. A zero-area bbox is accepted —
   * see {@link clearHighlight} for the inverse operation.
   */
  scrollToRegion: (page: number, bbox: BBox, options?: ScrollToRegionOptions) => void;

  /**
   * Remove the active highlight, if any. The viewer's scroll position is
   * preserved. Safe to call multiple times.
   */
  clearHighlight: () => void;

  /**
   * Set the viewer's page rotation. Accepts only multiples of 90; values
   * outside this set are silently ignored (pdf.js itself throws on
   * arbitrary rotations).
   *
   * @remarks
   * pdf.js applies rotation as a transform on the page's viewport, so an
   * active highlight overlay re-lays itself out on the next
   * `rotationchanging` event without any work on the caller's part.
   */
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;

  /**
   * Set the viewer's zoom level (1.0 = 100%). Accepts the same range
   * `pdfViewer.currentScale` does; out-of-bounds values are clamped by
   * pdf.js.
   *
   * @remarks
   * The active highlight tracks the new scale on the next `scalechanging`
   * event. The viewer's scroll anchor moves to keep the visible center
   * roughly stable, matching pdf.js's default behavior.
   */
  setZoom: (scale: number) => void;
}

/**
 * Per-call overrides for {@link PdfViewerHandle.scrollToRegion}. Each field
 * defers to the matching `<PdfViewer highlight…>` prop when omitted, and
 * finally to the built-in default.
 */
export interface ScrollToRegionOptions {
  /**
   * Auto-fade the highlight after this many milliseconds. `undefined`
   * (default) keeps the highlight visible until the next `scrollToRegion`
   * call or an explicit `clearHighlight()`.
   *
   * Setting this to `0` is treated as "no auto-fade" — pass a positive
   * integer to opt in.
   */
  autoFadeAfterMs?: number;

  /**
   * CSS transition length (ms) used during the fade-out. Has no effect when
   * {@link autoFadeAfterMs} is not set. Default: `1000` ms.
   */
  fadeDurationMs?: number;

  /**
   * Extra CSS pixels of space reserved between the viewport's top edge and
   * the highlight after scrolling. Useful when a sticky toolbar or header
   * would otherwise occlude the landing position. Default: `0`.
   *
   * Wins over {@link topOffsetRatio} when both are set.
   */
  topOffset?: number;

  /**
   * Fraction of the viewer container's client height to reserve above the
   * highlight. Computed at call time, so it adapts to resized viewports.
   * Ignored when {@link topOffset} is also set. Default: `undefined`.
   */
  topOffsetRatio?: number;
}
