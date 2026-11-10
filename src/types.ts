import type { ReactNode } from "react";
import type { NamedZoomMode } from "./context/pdf-store";

/**
 * Options forwarded to pdf.js's `getDocument(...)`. Set once when the
 * document loads. Changing after mount is a no-op until `url` changes,
 * which triggers a full session remount and reloads with the new options.
 *
 * Common uses:
 * - CJK / non-Latin PDFs: set `cMapUrl` + `cMapPacked: true` so embedded
 *   Adobe CMap fonts resolve. Pair with `standardFontDataUrl` for PDFs
 *   that reference unembedded standard fonts.
 * - Scanned PDFs: set `wasmUrl` (+ `iccUrl` for color-managed scans) so
 *   pdf.js can decode JBIG2/CCITT and JPEG2000 images, which v5 moved to
 *   wasm. Without it those images fail to decode and render blank.
 * - Authenticated endpoints: `httpHeaders` carries `Authorization` /
 *   custom headers; `withCredentials: true` opts into cookies for
 *   same-site CORS requests.
 * - Encrypted PDFs: `password` decrypts on first read. Pass `undefined`
 *   to let pdf.js surface a `PasswordException` on `onLoadError`.
 */
export interface PdfDocumentOptions {
  /** Base URL where Adobe CMaps live. Include the trailing slash. */
  cMapUrl?: string;
  /** Default `true`. Set `false` only when serving unpacked CMaps. */
  cMapPacked?: boolean;
  /** Base URL where the standard font data lives. Include the trailing slash. */
  standardFontDataUrl?: string;
  /**
   * Base URL where pdf.js's wasm image decoders live (JBIG2/CCITT and
   * JPEG2000, typical in scanned PDFs). Include the trailing slash — pdf.js
   * appends file names directly. Copy from `pdfjs-dist/wasm/`. Omitting it
   * leaves those images undecoded (blank).
   */
  wasmUrl?: string;
  /**
   * Base URL where pdf.js's ICC color profiles live, for color-managed
   * (CMYK/ICC) scans. Include the trailing slash. Copy from
   * `pdfjs-dist/iccs/`.
   */
  iccUrl?: string;
  /** Extra HTTP headers attached to the document fetch. */
  httpHeaders?: Record<string, string>;
  /** Send cookies on cross-origin fetches. Default `false`. */
  withCredentials?: boolean;
  /** Decryption password for encrypted PDFs. */
  password?: string;
}

/**
 * Options forwarded to `new PDFViewer(...)`. Read once at viewer
 * construction — toggling values after mount is a no-op until the
 * document remounts via a `url` change.
 *
 * Common uses:
 * - `pageColors`: dark-mode rendering driven by pdf.js itself (no CSS
 *   filter hacks). Background and foreground must both be set.
 * - `removePageBorders`: drop the default 9px page border + 40px scrollbar
 *   reserve so named zoom modes render pages flush to the container.
 * - `maxCanvasPixels` / `maxCanvasDim`: clamp canvas memory on
 *   resource-constrained devices (very tall scans, mobile).
 */
export interface PdfViewerOptions {
  /**
   * Native dark-mode-ish rendering. pdf.js inverts/maps the page's existing
   * colors against this pair when rasterising, so text stays sharp (unlike
   * `filter: invert`).
   */
  pageColors?: { background: string; foreground: string };
  /**
   * Drop pdf.js's 40px `SCROLLBAR_PADDING` reserve + 9px page border so
   * `"page-width"` / `"page-fit"` / `"auto"` zoom modes render pages flush
   * to the container's content edges. Default `false`.
   */
  removePageBorders?: boolean;
  /**
   * Hard ceiling on the canvas pixel count (width × height) for a single
   * page. pdf.js downscales above this. Default is `2^24` (≈16 MP) in
   * pdf.js 5.x.
   */
  maxCanvasPixels?: number;
  /** Hard ceiling on either dimension of the canvas in pixels. */
  maxCanvasDim?: number;
  /**
   * Detect URLs inside the rendered text and make them clickable. Default
   * `true`. Disable for security-sensitive contexts where consumer-supplied
   * PDFs shouldn't be able to surface link targets.
   */
  enableAutoLinking?: boolean;
}

/**
 * Normalized bounding box for block-level highlights.
 *
 * - Integer components in `[0, 1000]`.
 * - Top-left origin, `y` down (CSS-style, opposite to PDF user space).
 * - Single-page; multi-page regions are expressed as `(page, bbox)` pairs.
 */
export type BBox = [x0: number, y0: number, x1: number, y1: number];

/**
 * Block of text on a single PDF page from an upstream layout extractor
 * (e.g. PageIndex). Only `bbox` and `page` participate in the highlight
 * pipeline; `text` is advisory.
 */
export interface PdfTextBlock {
  block_id: string;
  bbox: BBox;
  text?: string;
}

export interface PdfViewerProps {
  /** PDF source URL. When `undefined` the viewer renders an empty container. */
  url: string | undefined;

  className?: string;

  /** Render the selectable text layer above each page. Default `true`. */
  renderTextLayer?: boolean;

  /** Render the annotation layer (links, forms). Default `false`. */
  renderAnnotationLayer?: boolean;

  /**
   * Initial page on mount (uncontrolled), 1-based. Mutually exclusive with
   * `currentPage` — when both are set, `currentPage` wins and dev logs a
   * one-shot warning. Changing after mount is a no-op.
   */
  defaultPage?: number;

  /**
   * Controlled current page. Loop-back suppression prevents the
   * user-scroll → `onPageChange` → setState → prop write cycle. Mixing with
   * `ref.goToPage(N)` is supported provided the parent keeps state in sync
   * via `onPageChange`; the first mixed-mode call logs a dev warning.
   */
  currentPage?: number;

  /** Fired on user scroll or controlled page change. */
  onPageChange?: (page: number) => void;

  /** Fired once per loaded document, after pdf.js dispatches `pagesloaded`. */
  onTotalPagesChange?: (total: number) => void;

  /**
   * Fired on every container scroll event with `scrollTop`. Fires at native
   * scroll rate — keep the handler cheap.
   */
  onScroll?: (offset: number) => void;

  /** Fired once the document has loaded. */
  onLoadSuccess?: (numPages: number) => void;

  /**
   * Fired on download/parse failure. Receives `PdfDownloadError`,
   * `PdfDecodeError`, or `PdfCorsError`; the raw error is preserved as
   * `.cause`.
   */
  onLoadError?: (error: Error) => void;

  /**
   * Initial pdf.js zoom mode applied on first paint. Default `"auto"` matches
   * mozilla's reference viewer (caps scale at 1.25 so portrait pages don't
   * overshoot in wide containers). Side-panel-style consumers usually want
   * `"page-width"` so the page always fills the available width.
   */
  defaultZoomMode?: NamedZoomMode;

  /** Default for {@link ScrollToRegionOptions.autoFadeAfterMs}. */
  highlightAutoFadeMs?: number;

  /** Default for {@link ScrollToRegionOptions.fadeDurationMs}. Default: `1000` ms. */
  highlightFadeDurationMs?: number;

  /**
   * Default for {@link ScrollToRegionOptions.topOffset}. Wins over
   * `highlightTopOffsetRatio` when both are set.
   */
  highlightTopOffset?: number;

  /** Default for {@link ScrollToRegionOptions.topOffsetRatio}. */
  highlightTopOffsetRatio?: number;

  /**
   * Default for {@link ScrollToRegionOptions.resetZoom}. When `true`,
   * `scrollToRegion` resets zoom to `1.0` before scrolling so the highlight
   * lands at a predictable visual size. Default: `false` (preserves the
   * user's current zoom).
   */
  highlightResetZoom?: boolean;

  /**
   * Wire 2-finger touchscreen pinch and Ctrl+wheel / trackpad pinch to
   * `pdfViewer.updateScale`. Default `true`. Set `false` when a consumer
   * owns global zoom gestures and doesn't want the viewer to intercept
   * wheel events.
   */
  enablePinchZoom?: boolean;

  /**
   * Enable click-and-drag panning when zoomed beyond 100%. The gesture
   * stays passive until the pointer moves past a small activation
   * threshold, so a simple click never blocks native text selection;
   * past the threshold the cursor becomes `grabbing` and the container
   * scrolls. At `scale <= 1` the listener is fully inert. Default `true`.
   */
  enableMousePan?: boolean;

  /**
   * Options forwarded to pdf.js's `getDocument(...)`. See
   * {@link PdfDocumentOptions}. Set once per load — to apply a change,
   * also bump the `url` (e.g. with a cache-busting query) so the session
   * remounts.
   */
  documentOptions?: PdfDocumentOptions;

  /**
   * Options forwarded to `new PDFViewer(...)`. See {@link PdfViewerOptions}.
   * Read once at construction — toggling after mount is a no-op.
   */
  viewerOptions?: PdfViewerOptions;

  /**
   * Replace the default `.pdfv-highlight` div. The returned node is portalled
   * into the same target with the same positioning. Return `null` to suppress
   * the visual entirely.
   */
  renderHighlight?: (info: HighlightRenderInfo) => ReactNode;

  /**
   * After load, rendered as a sibling of the canvas (toolbars, sidebars,
   * floating controls). Before load, acts as the loading slot.
   */
  children?: ReactNode;
}

/**
 * Passed to {@link PdfViewerProps.renderHighlight}. `rect` is in CSS pixels
 * relative to the portal target's content frame — apply as
 * `position: absolute; left/top/width/height`.
 */
export interface HighlightRenderInfo {
  page: number;
  bbox: BBox;
  rect: { left: number; top: number; width: number; height: number };
  /** Flips `true` after the auto-fade timer fires; consumer drives the visual. */
  fading: boolean;
  fadeDurationMs: number;
}

/**
 * Imperative handle exposed via `ref`. All methods are safe to call before
 * the document loads — `goToPage` queues, getters return `0`, `scrollToRegion`
 * is a no-op, `clearHighlight` always succeeds.
 */
export interface PdfViewerHandle {
  /** Jump to a 1-based page. Same-page calls are no-ops. */
  goToPage: (page: number) => void;
  getCurrentPage: () => number;
  getTotalPages: () => number;

  /**
   * Scroll into view and overlay a single region. Replaces any active
   * highlight (the viewer holds at most one). `options` overrides the
   * matching `<PdfViewer highlight…>` defaults.
   *
   * Vertical anchor is the bbox's midpoint so the highlight isn't clipped by
   * the viewport's top edge.
   */
  scrollToRegion: (page: number, bbox: BBox, options?: ScrollToRegionOptions) => void;

  /** Remove the active highlight. Scroll position is preserved. */
  clearHighlight: () => void;

  /** Only multiples of 90 are accepted; other values are silently ignored. */
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;

  /** `1.0` = 100%. Clamped by pdf.js. Switches zoom mode to `"custom"`. */
  setZoom: (scale: number) => void;

  /**
   * Switch to a pdf.js named zoom mode — pages then reflow against the
   * container size and survive resize automatically. Use `"auto"` to revert
   * to the default fit behaviour.
   */
  setZoomMode: (mode: NamedZoomMode) => void;
}

/** How {@link ScrollToRegionOptions.fit} zooms to a small region. */
export interface ScrollToRegionFit {
  /** Zoom only when the region's shorter side is under this many CSS px. Default: `48`. */
  minSidePx?: number;
  /** Share of the viewport the region fills after zooming, each way. Default: `0.5`. */
  fill?: number;
  /** Highest scale the fit zooms to (`1` = 100%). Default: `4`. */
  maxScale?: number;
}

export interface ScrollToRegionOptions {
  /**
   * Fade after N ms. `undefined` (default) or `0` disables auto-fade —
   * highlight persists until the next `scrollToRegion` or `clearHighlight()`.
   */
  autoFadeAfterMs?: number;

  /** Fade-out transition length. Default: `1000` ms. */
  fadeDurationMs?: number;

  /**
   * Pixels reserved between viewport top and the highlight (e.g. for a
   * sticky header). Wins over {@link topOffsetRatio} when both are set.
   * Default: `0`.
   */
  topOffset?: number;

  /**
   * Fraction of the container's `clientHeight` to reserve above the
   * highlight. Computed per call so it tracks resizes. Ignored when
   * {@link topOffset} is set.
   */
  topOffsetRatio?: number;

  /**
   * Which frame `bbox` is in. `"page"` (default): the page as stored, before
   * its `/Rotate` — the frame of the block bboxes OCR writes. `"displayed"`:
   * the page as it reads after `/Rotate`, top-left of what the user (or a
   * model looking at a rendered page image) sees. Same on unrotated pages.
   * Only the PDF's own `/Rotate` counts, never the viewer's `setRotation`:
   * the highlight follows that on its own either way.
   */
  frame?: "page" | "displayed";

  /**
   * Zoom in when the region is too small to see at the current zoom: its
   * shorter side under `minSidePx`, as a small label on a large drawing
   * is at page width. The viewer then zooms so the region fills `fill` of the
   * viewport each way (up to `maxScale`) and centers it. `true` uses the
   * defaults; off (default) keeps the current zoom and scrolls vertically.
   */
  fit?: boolean | ScrollToRegionFit;

  /**
   * Reset zoom to `1.0` before scrolling. Useful when the consumer wants the
   * highlight to land at a predictable visual size regardless of the user's
   * current zoom level. When `false` (default), `scrollToRegion` scrolls at
   * the live zoom.
   */
  resetZoom?: boolean;
}
