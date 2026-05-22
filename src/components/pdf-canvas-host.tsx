import { AnnotationMode, type PDFDocumentProxy } from "pdfjs-dist";
import { EventBus, PDFLinkService, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { useRef } from "react";

import { useMountEffect } from "../hooks/use-mount-effect";
import type { PdfViewerProps } from "../types";

// `TextLayerMode` lives in `pdf_viewer.mjs` but isn't part of its public export
// list (only the underlying number is). Mirror the constants here — they have
// been stable since pdf.js 4.x and are also the values pdf.js itself
// constructs at runtime.
const TextLayerMode = {
  DISABLE: 0,
  ENABLE: 1,
} as const;

interface PdfCanvasHostProps {
  /**
   * Document handed in from `<PdfViewer />`. The parent owns the "is the doc
   * ready?" question and only mounts this host once the document has resolved
   * — see `<PdfViewer />`. That keeps our mount effect free of the "what if
   * the doc arrives later?" branch that previously skipped `setDocument` and
   * left the viewer blank.
   *
   * The parent must remount this component (via `key`) whenever `pdfDocument`
   * or the render-layer flags change.
   */
  pdfDocument: PDFDocumentProxy;
  renderTextLayer: NonNullable<PdfViewerProps["renderTextLayer"]>;
  renderAnnotationLayer: NonNullable<PdfViewerProps["renderAnnotationLayer"]>;
  className?: string;
  /**
   * Bubbles the constructed `PDFViewer` instance up to the parent so the parent
   * can drive page navigation, expose imperative handles, etc. Called exactly
   * once per mount, synchronously inside the mount effect.
   */
  onViewerReady?: (viewer: PDFViewer) => void;
  /**
   * Optional container `scroll` listener. Wired directly to the scrollable
   * container that pdf.js virtualizes inside; we forward `scrollTop` raw so
   * the parent can decide on debouncing strategy. pdf.js's own page tracking
   * runs off `watchScroll`, so this is purely a consumer-facing signal.
   */
  onScroll?: (offset: number) => void;
}

/**
 * Mounts a pdf.js `PDFViewer` against a React-owned container div.
 *
 * React deliberately does NOT control the `.pdfViewer` subtree — pdf.js mutates
 * it directly (creating page wrappers, canvases, text layers). We hand pdf.js a
 * stable container via `ref` and run setup / teardown in a single mount effect.
 *
 * Identity is driven by the parent through `key={...}`: whenever the document
 * or render-layer flags change, the parent remounts this host, which gives us
 * a clean PDFViewer rebuild without any dependency-array choreography.
 */
export function PdfCanvasHost({
  pdfDocument,
  renderTextLayer,
  renderAnnotationLayer,
  className,
  onViewerReady,
  onScroll,
}: PdfCanvasHostProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  // Latest-callback refs so we can attach stable listeners that always invoke
  // the most recent closure without re-binding (StrictMode-safe).
  const onViewerReadyRef = useRef(onViewerReady);
  onViewerReadyRef.current = onViewerReady;
  const onScrollRef = useRef(onScroll);
  onScrollRef.current = onScroll;

  useMountEffect(() => {
    const container = containerRef.current;
    const viewer = viewerRef.current;
    if (!container || !viewer) {
      return;
    }

    const eventBus = new EventBus();
    const linkService = new PDFLinkService({ eventBus });

    const pdfViewer = new PDFViewer({
      container,
      viewer,
      eventBus,
      linkService,
      textLayerMode: renderTextLayer ? TextLayerMode.ENABLE : TextLayerMode.DISABLE,
      annotationMode: renderAnnotationLayer ? AnnotationMode.ENABLE_FORMS : AnnotationMode.DISABLE,
    });
    linkService.setViewer(pdfViewer);

    // Default to "auto" so pages reflow against the container width. pdf.js
    // accepts a numeric `currentScale` later (set via `setZoom`); when a
    // consumer pins the zoom we leave it alone on resize — see the
    // ResizeObserver below.
    //
    // The setter is a no-op until `_pages` has been populated, which
    // happens during `setDocument` and is announced by `pagesinit`. We hook
    // it once there so the initial scale is always a keyword (which makes
    // the ResizeObserver below actually reflow).
    eventBus.on(
      "pagesinit",
      () => {
        if (pdfViewer.currentScaleValue === undefined || pdfViewer.currentScaleValue === null) {
          pdfViewer.currentScaleValue = "auto";
        }
      },
      { once: true },
    );

    // Parent guarantees `pdfDocument` is ready at mount time — no nullish
    // branch here.
    pdfViewer.setDocument(pdfDocument);
    linkService.setDocument(pdfDocument, null);

    onViewerReadyRef.current?.(pdfViewer);

    const handleScroll = () => {
      onScrollRef.current?.(container.scrollTop);
    };
    container.addEventListener("scroll", handleScroll, { passive: true });

    // Reflow pages when the container resizes. pdf.js does not subscribe to
    // its container's size on its own (it only listens for window `resize`
    // events, which don't fire when a parent flex/grid cell or a resizable
    // splitter shrinks). We re-apply the current scale value so the viewer
    // recomputes page widths against the new container size.
    //
    // Behaviour rules:
    //  - String values that aren't pure numbers (`"auto"`, `"page-width"`,
    //    `"page-fit"`, …) are re-applied so pdf.js recomputes the scale.
    //  - Numeric values (set via `setZoom(1.5)`) are LEFT ALONE — a consumer
    //    pinning zoom expects the page size to stay fixed even when the
    //    container resizes.
    //  - First callback fires synchronously on `observe()`; we guard against
    //    that to avoid a redundant relayout before the doc is rendered.
    let observerArmed = false;
    const resizeObserver = new ResizeObserver(() => {
      if (!observerArmed) {
        observerArmed = true;
        return;
      }
      const value = pdfViewer.currentScaleValue;
      if (typeof value !== "string" || value === "") {
        return;
      }
      // Pure numeric strings (e.g. "1.5") indicate a pinned scale.
      if (!Number.isNaN(Number(value))) {
        return;
      }
      pdfViewer.currentScaleValue = value;
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      container.removeEventListener("scroll", handleScroll);
      pdfViewer.cleanup();
    };
  });

  return (
    <div ref={containerRef} className={className}>
      <div ref={viewerRef} className="pdfViewer" />
    </div>
  );
}
