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

    // Parent guarantees `pdfDocument` is ready at mount time — no nullish
    // branch here.
    pdfViewer.setDocument(pdfDocument);
    linkService.setDocument(pdfDocument, null);

    onViewerReadyRef.current?.(pdfViewer);

    const handleScroll = () => {
      onScrollRef.current?.(container.scrollTop);
    };
    container.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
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
