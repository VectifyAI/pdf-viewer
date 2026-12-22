import { type CSSProperties, useRef } from "react";
import type { NamedZoomMode } from "../context/pdf-store";
import { useMountEffect } from "../hooks/use-mount-effect";
import { AnnotationEditorType, AnnotationMode, type PDFDocumentProxy } from "../lib/pdfjs";
import { EventBus, PDFLinkService, PDFViewer } from "../lib/pdfjs-viewer";
import type { PdfViewerOptions, PdfViewerProps } from "../types";

// `drawingDelay` defers the canvas re-render until the gesture settles —
// CSS transform handles interim frames. 400 ms matches pdf.js's own viewer.
const PINCH_DRAWING_DELAY_MS = 400;
// Clamp per-frame wheel delta so a single coarse-mouse tick can't multiply
// scale by more than ~50%.
const WHEEL_DELTA_CLAMP = 50;
const WHEEL_SCALE_SENSITIVITY = 0.01;
// Pixels the pointer must travel before we claim the gesture as a pan and
// preventDefault. Below this threshold the gesture is treated as a click,
// so native text selection still works.
const PAN_ACTIVATION_THRESHOLD_PX = 4;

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
  /** Initial named scale applied on `pagesinit`. Defaults to `"auto"`. */
  defaultZoomMode?: NamedZoomMode;
  className?: string;
  /** Called exactly once per mount, synchronously inside the mount effect. */
  onViewerReady?: (viewer: PDFViewer) => void;
  /** Raw `scrollTop`; consumer decides on debouncing. */
  onScroll?: (offset: number) => void;
  /**
   * Wire 2-finger touch pinch (mobile/tablet) and Ctrl+wheel / trackpad
   * pinch (desktop) to `pdfViewer.updateScale`. Default `true`.
   */
  enablePinchZoom?: boolean;
  /**
   * Click-and-drag panning when `scale > 1`. Inert at `scale <= 1` so text
   * selection and the default cursor are preserved. Default `true`.
   */
  enableMousePan?: boolean;
  /**
   * Forwarded verbatim to `new PDFViewer({ ... })`. Read once at construction.
   */
  viewerOptions?: PdfViewerOptions;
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
  defaultZoomMode = "auto",
  className,
  onViewerReady,
  onScroll,
  enablePinchZoom = true,
  enableMousePan = true,
  viewerOptions,
}: PdfCanvasHostProps) {
  const enablePinchZoomRef = useRef(enablePinchZoom);
  enablePinchZoomRef.current = enablePinchZoom;
  const enableMousePanRef = useRef(enableMousePan);
  enableMousePanRef.current = enableMousePan;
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

    // Aborted on cleanup so pdf.js detaches its ResizeObserver and scroll listener.
    const lifecycleController = new AbortController();

    const eventBus = new EventBus();
    const linkService = new PDFLinkService({ eventBus });

    // `abortSignal` is accepted at runtime since pdf.js 5.x but missing from
    // its public .d.ts; widen the constructor parameter type so TS is happy.
    const pdfViewer = new (
      PDFViewer as unknown as new (
        opts: ConstructorParameters<typeof PDFViewer>[0] & { abortSignal?: AbortSignal },
      ) => PDFViewer
    )({
      container,
      viewer,
      eventBus,
      linkService,
      abortSignal: lifecycleController.signal,
      textLayerMode: renderTextLayer ? TextLayerMode.ENABLE : TextLayerMode.DISABLE,
      annotationMode: renderAnnotationLayer ? AnnotationMode.ENABLE_FORMS : AnnotationMode.DISABLE,
      // Must be DISABLE, not the default NONE: any other mode makes pdf.js
      // create an AnnotationEditorUIManager, which registers document-level
      // dragover/drop listeners that crash on any file drag while the viewer
      // is mounted ("TypeError: this.#editorTypes is not iterable" — the
      // field stays null until an editing mode is entered, which this
      // read-only viewer never does).
      annotationEditorMode: AnnotationEditorType.DISABLE,
      // PdfViewerOptions is forwarded as-is. pdf.js reads each field via
      // `??` / `||` defaults, so `undefined` keys are inert — no need to
      // pre-filter. Read once at construction.
      ...viewerOptions,
    });
    linkService.setViewer(pdfViewer);

    // Seed the initial scale as a named keyword so pages reflow against
    // container width. The setter is a no-op before `_pages` is populated,
    // which `pagesinit` announces.
    eventBus.on(
      "pagesinit",
      () => {
        if (pdfViewer.currentScaleValue === undefined || pdfViewer.currentScaleValue === null) {
          pdfViewer.currentScaleValue = defaultZoomMode;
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
    // flex/grid/splitter shrink leaves pages mis-sized. We compensate two
    // different ways depending on how the current scale was set:
    //   - Named keyword (`"auto"`, `"page-width"`, …): re-apply the keyword
    //     so pdf.js recomputes scale against the new container size.
    //   - Numeric (set via `setZoom`): scale `currentScale` proportionally
    //     to the new container width. This preserves the user's intent
    //     ("I want it this big *relative to* the container") while avoiding
    //     horizontal overflow when the viewer shrinks. pdf.js clamps the
    //     resulting value to `[MIN_SCALE, MAX_SCALE]` internally.
    let observerArmed = false;
    let previousWidth = 0;
    const resizeObserver = new ResizeObserver(() => {
      const newWidth = container.clientWidth;
      if (!observerArmed) {
        // First callback fires synchronously on `observe()`; capture the
        // baseline width without acting on it. Subsequent callbacks compare
        // against this baseline to derive a proportional scale delta.
        observerArmed = true;
        previousWidth = newWidth;
        return;
      }
      if (newWidth === 0 || previousWidth === 0) {
        // Layout not settled (e.g. `display: none` ancestor). Skip rather
        // than divide by zero; pick up the real width on the next entry.
        previousWidth = newWidth;
        return;
      }
      const value = pdfViewer.currentScaleValue;
      if (typeof value !== "string" || value === "") {
        previousWidth = newWidth;
        return;
      }
      if (Number.isNaN(Number(value))) {
        // Named mode — re-apply the keyword to recompute against new size.
        pdfViewer.currentScaleValue = value;
      } else if (newWidth !== previousWidth) {
        // Numeric mode — scale proportionally to the width delta.
        pdfViewer.currentScale = pdfViewer.currentScale * (newWidth / previousWidth);
      }
      previousWidth = newWidth;
    });
    resizeObserver.observe(container);

    // Touchscreen pinch via pdf.js's own `TouchManager`; trackpad +
    // Ctrl+wheel via a local handler. Both call `updateScale`.
    const pinchAbortController = new AbortController();
    const touchManager = createTouchManager({
      container,
      signal: pinchAbortController.signal,
      isPinchingDisabled: () => !enablePinchZoomRef.current,
      onPinching: (origin, pDistance, distance) => {
        if (pDistance <= 0) return;
        pdfViewer.updateScale({
          scaleFactor: distance / pDistance,
          origin,
          drawingDelay: PINCH_DRAWING_DELAY_MS,
        });
      },
    });

    const handleWheel = (event: WheelEvent) => {
      if (!enablePinchZoomRef.current || !event.ctrlKey) return;
      event.preventDefault();
      const delta = Math.max(-WHEEL_DELTA_CLAMP, Math.min(WHEEL_DELTA_CLAMP, event.deltaY));
      const scaleFactor = 1 - delta * WHEEL_SCALE_SENSITIVITY;
      pdfViewer.updateScale({
        scaleFactor,
        origin: [event.clientX, event.clientY],
        drawingDelay: PINCH_DRAWING_DELAY_MS,
      });
    };
    // `passive: false` so `preventDefault` actually suppresses the
    // browser's default Ctrl+wheel page zoom.
    container.addEventListener("wheel", handleWheel, { passive: false });

    // Click-and-drag panning while zoomed past 100%. The handler stays
    // dormant until the pointer moves further than PAN_ACTIVATION_THRESHOLD_PX
    // — only then does it claim the gesture and preventDefault. Below that
    // the browser's native click/text-selection path runs untouched, so a
    // simple click never blocks text selection even at scale > 1.
    let activePan: { pointerId: number; cleanup: () => void } | null = null;

    const updatePanCursor = () => {
      if (activePan !== null) return;
      const enabled = enableMousePanRef.current && pdfViewer.currentScale > 1;
      container.style.cursor = enabled ? "grab" : "";
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (!enableMousePanRef.current) return;
      if (event.button !== 0) return;
      if (pdfViewer.currentScale <= 1) return;
      if (activePan !== null) return;

      const startX = event.clientX;
      const startY = event.clientY;
      const startLeft = container.scrollLeft;
      const startTop = container.scrollTop;
      const pointerId = event.pointerId;
      let promoted = false;

      const scrollFromStart = (moveEvent: PointerEvent): void => {
        container.scrollLeft = startLeft - (moveEvent.clientX - startX);
        container.scrollTop = startTop - (moveEvent.clientY - startY);
      };

      // Promote the pending gesture into a real pan. We only call
      // preventDefault / setPointerCapture *here* — by this point the
      // pointer has moved past the activation threshold, so we are
      // confident the user wanted to drag, not select text.
      const promoteToPan = (moveEvent: PointerEvent): void => {
        promoted = true;
        moveEvent.preventDefault();
        try {
          container.setPointerCapture(pointerId);
        } catch {
          // Pointer capture is best-effort — some synthetic events refuse.
        }
        // A native text selection may already have started in the few
        // pixels before activation; clear it so the user isn't left with
        // a stray highlight after panning.
        const selection = container.ownerDocument?.defaultView?.getSelection();
        if (selection && !selection.isCollapsed) {
          selection.removeAllRanges();
        }
        container.style.cursor = "grabbing";
        scrollFromStart(moveEvent);
      };

      const handleMove = (moveEvent: PointerEvent): void => {
        if (moveEvent.pointerId !== pointerId) return;
        if (promoted) {
          scrollFromStart(moveEvent);
          return;
        }
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (dx * dx + dy * dy >= PAN_ACTIVATION_THRESHOLD_PX * PAN_ACTIVATION_THRESHOLD_PX) {
          promoteToPan(moveEvent);
        }
      };

      // Listen on the document so a release outside the container still
      // tears down the listeners (the pending gesture has no pointer capture).
      const target: Document | HTMLElement = container.ownerDocument ?? container;
      const cleanup = (): void => {
        target.removeEventListener("pointermove", handleMove as EventListener);
        target.removeEventListener("pointerup", cleanup);
        target.removeEventListener("pointercancel", cleanup);
        if (promoted) {
          try {
            container.releasePointerCapture(pointerId);
          } catch {
            // Already released by the browser.
          }
        }
        activePan = null;
        updatePanCursor();
      };

      target.addEventListener("pointermove", handleMove as EventListener);
      target.addEventListener("pointerup", cleanup);
      target.addEventListener("pointercancel", cleanup);
      activePan = { pointerId, cleanup };
    };

    container.addEventListener("pointerdown", handlePointerDown);
    eventBus.on("scalechanging", updatePanCursor);

    return () => {
      resizeObserver.disconnect();
      container.removeEventListener("scroll", handleScroll);
      container.removeEventListener("wheel", handleWheel);
      container.removeEventListener("pointerdown", handlePointerDown);
      eventBus.off("scalechanging", updatePanCursor);
      activePan?.cleanup();
      pinchAbortController.abort();
      touchManager?.destroy();
      // Takes the pages out, and keeps a document still being set up from adding them later.
      // `cleanup()` does neither: under StrictMode the next mount's pages would follow this one's,
      // which nothing renders any more. The public .d.ts leaves out that it takes null.
      (pdfViewer.setDocument as (document: PDFDocumentProxy | null) => void).call(pdfViewer, null);
      lifecycleController.abort();
    };
  });

  return (
    <div ref={containerRef} className={className} style={CONTAINER_STYLE}>
      <div ref={viewerRef} className="pdfViewer" />
    </div>
  );
}

interface TouchManagerLike {
  destroy(): void;
}

interface CreateTouchManagerArgs {
  container: HTMLElement;
  signal: AbortSignal;
  isPinchingDisabled: () => boolean;
  onPinching: (origin: [number, number], pDistance: number, distance: number) => void;
}

type TouchManagerCtor = new (args: CreateTouchManagerArgs) => TouchManagerLike;

// pdf.js sets `globalThis.pdfjsLib` at load time; pulling `TouchManager`
// off it avoids a static import that vitest's `vi.mock("../lib/pdfjs")`
// would otherwise force every test suite to stub.
function createTouchManager(args: CreateTouchManagerArgs): TouchManagerLike | null {
  const lib = (globalThis as { pdfjsLib?: { TouchManager?: TouchManagerCtor } }).pdfjsLib;
  const Ctor = lib?.TouchManager;
  if (typeof Ctor !== "function") {
    return null;
  }
  return new Ctor(args);
}
