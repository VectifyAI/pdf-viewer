import { AnnotationMode, type PDFDocumentProxy } from "pdfjs-dist";
import { EventBus, PDFLinkService, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { type CSSProperties, useRef } from "react";

import { useMountEffect } from "../hooks/use-mount-effect";
import type { PdfViewerProps } from "../types";

// `TextLayerMode` constants aren't in `pdf_viewer.mjs`'s public exports;
// the numeric values have been stable since pdf.js 4.x.
const TextLayerMode = {
  DISABLE: 0,
  ENABLE: 1,
} as const;

// Inlined so consumers don't need to ship a CSS file. pdf.js asserts
// `position: absolute` on its container.
const CONTAINER_STYLE: CSSProperties = {
  position: "absolute",
  inset: 0,
  overflow: "auto",
  backgroundColor: "var(--pdfv-background, rgb(240 240 240))",
};

interface PdfCanvasHostProps {
  /** Parent guarantees this is non-null and remounts via `key` on change. */
  pdfDocument: PDFDocumentProxy;
  renderTextLayer: NonNullable<PdfViewerProps["renderTextLayer"]>;
  renderAnnotationLayer: NonNullable<PdfViewerProps["renderAnnotationLayer"]>;
  className?: string;
  /** Called exactly once per mount, synchronously inside the mount effect. */
  onViewerReady?: (viewer: PDFViewer) => void;
  /** Raw `scrollTop`; consumer decides on debouncing. */
  onScroll?: (offset: number) => void;
}

/**
 * Hands a stable container to pdf.js's `PDFViewer`. React deliberately does
 * not control the `.pdfViewer` subtree — pdf.js mutates it directly. Identity
 * is `key`-driven from the parent; the viewer is never reconciled mid-life.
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
  // Latest-callback refs let listeners stay subscribed (StrictMode-safe).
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

    // Seed the initial scale as the keyword "auto" so pages reflow against
    // container width. The setter is a no-op before `_pages` is populated,
    // which `pagesinit` announces.
    eventBus.on(
      "pagesinit",
      () => {
        if (pdfViewer.currentScaleValue === undefined || pdfViewer.currentScaleValue === null) {
          pdfViewer.currentScaleValue = "auto";
        }
      },
      { once: true },
    );

    pdfViewer.setDocument(pdfDocument);
    linkService.setDocument(pdfDocument, null);

    onViewerReadyRef.current?.(pdfViewer);

    const handleScroll = () => {
      onScrollRef.current?.(container.scrollTop);
    };
    container.addEventListener("scroll", handleScroll, { passive: true });

    // pdf.js only watches window `resize`, not its container's size — so a
    // flex/grid/splitter shrink leaves pages mis-sized. Re-applying keyword
    // scale (`"auto"`, `"page-width"`, …) forces a reflow; numeric scales
    // (set via `setZoom`) are left alone so pinned zoom survives a resize.
    let observerArmed = false;
    const resizeObserver = new ResizeObserver(() => {
      if (!observerArmed) {
        // First callback fires synchronously on `observe()`; skip it.
        observerArmed = true;
        return;
      }
      const value = pdfViewer.currentScaleValue;
      if (typeof value !== "string" || value === "") {
        return;
      }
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
    <div ref={containerRef} className={className} style={CONTAINER_STYLE}>
      <div ref={viewerRef} className="pdfViewer" />
    </div>
  );
}
