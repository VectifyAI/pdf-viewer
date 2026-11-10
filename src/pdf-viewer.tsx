import {
  type CSSProperties,
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { HighlightOverlay } from "./components/highlight-overlay";
import { PdfCanvasHost } from "./components/pdf-canvas-host";
import { PdfProvider } from "./context/pdf-context";
import { createPdfStore, type LoadProgress } from "./context/pdf-store";
import { useControlledPage } from "./hooks/use-controlled-page";
import { useMountEffect } from "./hooks/use-mount-effect";
import {
  assertBBox,
  bboxToPdfDestArray,
  bboxToViewportRect,
  displayedBBoxToPageBBox,
} from "./lib/coords";
import { classifyPdfError } from "./lib/errors";
import { fitRegionScale, type ResolvedFit, resolveFit } from "./lib/fit";
import { isDevEnv } from "./lib/is-dev-env";
import { getDocument, type PDFDocumentProxy } from "./lib/pdfjs";
import type { PDFViewer } from "./lib/pdfjs-viewer";
import { checkPdfjsVersion } from "./lib/version";
import type { BBox, PdfViewerHandle, PdfViewerProps, ScrollToRegionOptions } from "./types";

const ROOT_BASE_CLASS = "pdfv-root";
const CONTAINER_BASE_CLASS = "pdfv-container";
const DEFAULT_FADE_DURATION_MS = 1000;
// pdf.js fires `onProgress` once per network chunk — hundreds of worker
// messages within a few milliseconds on fast connections or cache hits.
// Each store notification forces React into a *synchronous* rerender
// (useSyncExternalStore de-tearing), and back-to-back bursts trip React's
// nested-update limit ("Maximum update depth exceeded"). One leading
// notification plus a trailing flush per window is all a progress bar can
// display anyway.
const LOAD_PROGRESS_THROTTLE_MS = 150;

// Styles are inlined so the package ships zero CSS. The class names above
// stay as DOM hooks for consumers that prefer descendant CSS selectors.
const ROOT_STYLE: CSSProperties = {
  position: "relative",
  width: "100%",
  height: "100%",
  display: "flex",
  flexDirection: "column",
};
const CANVAS_SLOT_STYLE: CSSProperties = {
  position: "relative",
  flex: "1 1 0",
  minHeight: 0,
};
const FOOTER_SLOT_STYLE: CSSProperties = { flexShrink: 0 };
// The "no URL" branch never spins up pdf.js, so the container only needs the
// pdf.js-mandated positioning + the user-themable background. Live document
// containers (handled by `PdfCanvasHost`) keep their own copy of this style.
const EMPTY_CONTAINER_STYLE: CSSProperties = {
  position: "absolute",
  inset: 0,
  overflow: "auto",
  backgroundColor: "var(--pdfv-background, rgb(240 240 240))",
};

interface HighlightState {
  page: number;
  bbox: BBox;
  fading: boolean;
  fadeDurationMs: number;
}

/**
 * Headless PDF viewer. Renders a single document via pdf.js `getDocument`;
 * consumers compose toolbar/skeleton/highlight visuals through `children`,
 * the granular hooks, and `ref`.
 */
export const PdfViewer = forwardRef<PdfViewerHandle, PdfViewerProps>(
  function PdfViewer(props, ref) {
    if (!props.url) {
      return (
        <PdfViewerEmpty ref={ref} className={props.className}>
          {props.children}
        </PdfViewerEmpty>
      );
    }

    // `currentPage` is intentionally excluded — remounting on every page change
    // would destroy the pdf.js viewer.
    const sessionKey = [
      props.url,
      props.renderTextLayer === false ? "no-text" : "text",
      props.renderAnnotationLayer === true ? "annot" : "no-annot",
    ].join("|");

    return <PdfViewerSession key={sessionKey} {...props} url={props.url} ref={ref} />;
  },
);

interface PdfViewerEmptyProps extends Pick<PdfViewerProps, "className" | "children"> {}

const PdfViewerEmpty = forwardRef<PdfViewerHandle, PdfViewerEmptyProps>(function PdfViewerEmpty(
  { className, children },
  ref,
) {
  useImperativeHandle(
    ref,
    () => ({
      goToPage: () => {},
      getCurrentPage: () => 0,
      getTotalPages: () => 0,
      scrollToRegion: () => {},
      clearHighlight: () => {},
      setRotation: () => {},
      setZoom: () => {},
      setZoomMode: () => {},
    }),
    [],
  );

  // Inert store so hooks called from `children` don't throw.
  const store = useMemo(() => {
    const s = createPdfStore();
    s.setIsLoading(false);
    return s;
  }, []);

  return (
    <PdfProvider value={store}>
      <div className={[ROOT_BASE_CLASS, className].filter(Boolean).join(" ")} style={ROOT_STYLE}>
        <div className="pdfv-canvas-slot" style={CANVAS_SLOT_STYLE}>
          <div className={CONTAINER_BASE_CLASS} style={EMPTY_CONTAINER_STYLE} />
        </div>
        {children !== undefined ? (
          <div className="pdfv-footer-slot" style={FOOTER_SLOT_STYLE}>
            {children}
          </div>
        ) : null}
      </div>
    </PdfProvider>
  );
});

interface PdfViewerSessionProps extends Omit<PdfViewerProps, "url"> {
  url: string;
}

const PdfViewerSession = forwardRef<PdfViewerHandle, PdfViewerSessionProps>(
  function PdfViewerSession(
    {
      url,
      className,
      renderTextLayer = true,
      renderAnnotationLayer = false,
      defaultPage,
      currentPage,
      defaultZoomMode,
      highlightAutoFadeMs,
      highlightFadeDurationMs,
      highlightTopOffset,
      highlightTopOffsetRatio,
      highlightResetZoom,
      enablePinchZoom,
      enableMousePan,
      documentOptions,
      viewerOptions,
      renderHighlight,
      onLoadSuccess,
      onLoadError,
      onPageChange,
      onTotalPagesChange,
      onScroll,
      children,
    }: PdfViewerSessionProps,
    ref,
  ) {
    const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);
    const [pdfViewer, setPdfViewer] = useState<PDFViewer | null>(null);
    const [highlight, setHighlight] = useState<HighlightState | null>(null);

    const store = useMemo(() => createPdfStore(), []);

    // Refs (not state) so tripping a warning never causes a rerender or
    // suppresses across mounts.
    const defaultPlusCurrentWarnedRef = useRef(false);
    const mixedModeWarnedRef = useRef(false);
    warnOnDefaultPlusCurrent(defaultPage, currentPage, defaultPlusCurrentWarnedRef);

    // Read defaults via ref at call time so prop changes don't rebuild the
    // imperative handle.
    const highlightAutoFadeMsRef = useRef(highlightAutoFadeMs);
    highlightAutoFadeMsRef.current = highlightAutoFadeMs;
    const highlightFadeDurationMsRef = useRef(highlightFadeDurationMs);
    highlightFadeDurationMsRef.current = highlightFadeDurationMs;
    const highlightTopOffsetRef = useRef(highlightTopOffset);
    highlightTopOffsetRef.current = highlightTopOffset;
    const highlightTopOffsetRatioRef = useRef(highlightTopOffsetRatio);
    highlightTopOffsetRatioRef.current = highlightTopOffsetRatio;
    const highlightResetZoomRef = useRef(highlightResetZoom);
    highlightResetZoomRef.current = highlightResetZoom;

    const onLoadSuccessRef = useRef(onLoadSuccess);
    onLoadSuccessRef.current = onLoadSuccess;
    const onLoadErrorRef = useRef(onLoadError);
    onLoadErrorRef.current = onLoadError;

    // Async `getPage().then(...)` checks this against its captured value to
    // bail when a newer call (or `clearHighlight`) has superseded it.
    const scrollGenerationRef = useRef(0);

    const fadeStartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const fadeEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const clearFadeTimersRef = useRef<() => void>(() => {});
    clearFadeTimersRef.current = () => {
      if (fadeStartTimerRef.current !== null) {
        clearTimeout(fadeStartTimerRef.current);
        fadeStartTimerRef.current = null;
      }
      if (fadeEndTimerRef.current !== null) {
        clearTimeout(fadeEndTimerRef.current);
        fadeEndTimerRef.current = null;
      }
    };
    useMountEffect(() => () => {
      clearFadeTimersRef.current();
      scrollGenerationRef.current++;
    });

    useMountEffect(() => {
      checkPdfjsVersion();

      let cancelled = false;
      // `documentOptions` is captured at mount; changing it later won't
      // restart the load (documented contract). Url changes already remount
      // via PdfViewer's `key`, which threads the new options through.
      const loadingTask = getDocument({ url, ...documentOptions });

      // Leading + trailing throttle (see LOAD_PROGRESS_THROTTLE_MS): the
      // first event lands immediately so the UI can switch off its
      // indeterminate state, bursts collapse into one trailing flush, and
      // settle/cleanup always sees the timer cleared.
      let lastProgressNotifyAt = Number.NEGATIVE_INFINITY;
      let pendingProgress: LoadProgress | null = null;
      let progressFlushTimer: ReturnType<typeof setTimeout> | null = null;
      const notifyProgress = (progress: LoadProgress): void => {
        lastProgressNotifyAt = Date.now();
        store.setLoadProgress(progress);
      };
      const flushPendingProgress = (): void => {
        progressFlushTimer = null;
        if (pendingProgress !== null) {
          const next = pendingProgress;
          pendingProgress = null;
          notifyProgress(next);
        }
      };
      const cancelPendingProgress = (): void => {
        if (progressFlushTimer !== null) {
          clearTimeout(progressFlushTimer);
          progressFlushTimer = null;
        }
        pendingProgress = null;
      };

      // pdf.js types `onProgress` as `Function`; assign through `unknown` so
      // we can use the concrete `{ loaded, total }` shape it actually fires.
      (
        loadingTask as unknown as {
          onProgress: (data: { loaded: number; total: number }) => void;
        }
      ).onProgress = (data) => {
        if (cancelled) return;
        const loaded = typeof data?.loaded === "number" ? data.loaded : 0;
        const total = typeof data?.total === "number" ? data.total : 0;
        const elapsed = Date.now() - lastProgressNotifyAt;
        if (elapsed >= LOAD_PROGRESS_THROTTLE_MS) {
          pendingProgress = null;
          notifyProgress({ loaded, total });
          return;
        }
        pendingProgress = { loaded, total };
        if (progressFlushTimer === null) {
          progressFlushTimer = setTimeout(
            flushPendingProgress,
            LOAD_PROGRESS_THROTTLE_MS - elapsed,
          );
        }
      };

      loadingTask.promise.then(
        (doc) => {
          if (cancelled) {
            doc.destroy();
            return;
          }
          // Land the final byte count before isLoading flips so consumers
          // never observe a stale progress value on a loaded document.
          if (progressFlushTimer !== null) {
            clearTimeout(progressFlushTimer);
          }
          flushPendingProgress();
          setPdfDocument(doc);
          store.setIsLoading(false);
          onLoadSuccessRef.current?.(doc.numPages);
        },
        (rawError: unknown) => {
          if (cancelled) {
            return;
          }
          cancelPendingProgress();
          store.setIsLoading(false);
          onLoadErrorRef.current?.(classifyPdfError(rawError, url));
        },
      );

      return () => {
        cancelled = true;
        cancelPendingProgress();
        loadingTask.destroy().catch(() => {});
        store.setLoadProgress(null);
      };
    });

    useMountEffect(() => {
      return () => {
        store.detachViewer();
      };
    });
    const handleViewerReady = (viewer: PDFViewer): void => {
      setPdfViewer(viewer);
      store.attachViewer(viewer);
    };

    const controller = useControlledPage({
      pdfViewer,
      currentPage,
      defaultPage,
      onPageChange,
      onTotalPagesChange,
    });

    // Refs let the imperative handle read the latest values without being
    // rebuilt on every page or viewer change.
    const currentPageRef = useRef(currentPage);
    currentPageRef.current = currentPage;
    const pdfViewerRef = useRef(pdfViewer);
    pdfViewerRef.current = pdfViewer;

    useImperativeHandle(
      ref,
      () => ({
        goToPage: (page: number) => {
          warnOnMixedMode(currentPageRef.current, mixedModeWarnedRef);
          controller.goToPage(page);
        },
        getCurrentPage: () => controller.getCurrentPage(),
        getTotalPages: () => controller.getTotalPages(),
        scrollToRegion: (page: number, bbox: BBox, options?: ScrollToRegionOptions) => {
          assertBBox(bbox);
          const viewer = pdfViewerRef.current;
          if (!viewer) {
            return;
          }
          clearFadeTimersRef.current();
          const generation = ++scrollGenerationRef.current;
          const fadeAfterMs = options?.autoFadeAfterMs ?? highlightAutoFadeMsRef.current;
          const fadeDurationMs =
            options?.fadeDurationMs ??
            highlightFadeDurationMsRef.current ??
            DEFAULT_FADE_DURATION_MS;
          const resetZoom = options?.resetZoom ?? highlightResetZoomRef.current ?? false;
          // Reset zoom BEFORE measuring topOffset / page geometry: the scale
          // setter synchronously rewrites page-div widths/heights, and our
          // scroll path reads `getBoundingClientRect`. Without this order,
          // we'd land using the pre-reset layout and the bbox would jump.
          if (resetZoom && viewer.currentScale !== 1) {
            viewer.currentScale = 1;
          }
          const topOffset = resolveTopOffset(
            viewer,
            options?.topOffset ?? highlightTopOffsetRef.current,
            options?.topOffsetRatio ?? highlightTopOffsetRatioRef.current,
          );

          scrollToRegionImpl(
            viewer,
            page,
            bbox,
            options?.frame ?? "page",
            resolveFit(options?.fit),
            topOffset,
            fadeDurationMs,
            setHighlight,
            () => generation === scrollGenerationRef.current,
          );

          if (typeof fadeAfterMs === "number" && fadeAfterMs > 0) {
            fadeStartTimerRef.current = setTimeout(() => {
              fadeStartTimerRef.current = null;
              if (generation !== scrollGenerationRef.current) {
                return;
              }
              setHighlight((prev) => (prev ? { ...prev, fading: true } : null));
              fadeEndTimerRef.current = setTimeout(() => {
                fadeEndTimerRef.current = null;
                if (generation !== scrollGenerationRef.current) {
                  return;
                }
                setHighlight(null);
              }, fadeDurationMs);
            }, fadeAfterMs);
          }
        },
        clearHighlight: () => {
          scrollGenerationRef.current++;
          clearFadeTimersRef.current();
          setHighlight(null);
        },
        setRotation: (rotation) => {
          store.setRotation(rotation);
        },
        setZoom: (scale) => {
          store.setZoom(scale);
        },
        setZoomMode: (mode) => {
          store.setZoomMode(mode);
        },
      }),
      [controller, store],
    );

    const rootClassName = [ROOT_BASE_CLASS, className].filter(Boolean).join(" ");

    if (!pdfDocument) {
      // Hold the viewport open while loading. No built-in skeleton — `children`
      // is rendered both as the loading slot (consumers reading `usePdfDocument`
      // can show a spinner) and as the footer slot once the document arrives.
      return (
        <PdfProvider value={store}>
          <div className={rootClassName} style={ROOT_STYLE}>
            <div className="pdfv-canvas-slot" style={CANVAS_SLOT_STYLE}>
              <div
                className={CONTAINER_BASE_CLASS}
                aria-busy="true"
                style={EMPTY_CONTAINER_STYLE}
              />
            </div>
            {children !== undefined ? (
              <div className="pdfv-footer-slot" style={FOOTER_SLOT_STYLE}>
                {children}
              </div>
            ) : null}
          </div>
        </PdfProvider>
      );
    }

    return (
      <PdfProvider value={store}>
        <div className={rootClassName} style={ROOT_STYLE}>
          <div className="pdfv-canvas-slot" style={CANVAS_SLOT_STYLE}>
            <PdfCanvasHost
              pdfDocument={pdfDocument}
              renderTextLayer={renderTextLayer}
              renderAnnotationLayer={renderAnnotationLayer}
              defaultZoomMode={defaultZoomMode}
              className={CONTAINER_BASE_CLASS}
              onViewerReady={handleViewerReady}
              onScroll={onScroll}
              enablePinchZoom={enablePinchZoom}
              enableMousePan={enableMousePan}
              viewerOptions={viewerOptions}
            />
            {highlight ? (
              <HighlightOverlay
                pdfViewer={pdfViewer}
                page={highlight.page}
                bbox={highlight.bbox}
                fading={highlight.fading}
                fadeDurationMs={highlight.fadeDurationMs}
                renderHighlight={renderHighlight}
              />
            ) : null}
          </div>
          {children !== undefined ? (
            <div className="pdfv-footer-slot" style={FOOTER_SLOT_STYLE}>
              {children}
            </div>
          ) : null}
        </div>
      </PdfProvider>
    );
  },
);

function scrollToRegionImpl(
  viewer: PDFViewer,
  page: number,
  requestedBbox: BBox,
  frame: "page" | "displayed",
  fit: ResolvedFit | null,
  topOffset: number,
  fadeDurationMs: number,
  setHighlight: (h: HighlightState | null) => void,
  isCurrent: () => boolean,
): void {
  const pdfDoc = viewer.pdfDocument;
  if (!pdfDoc) {
    return;
  }
  pdfDoc.getPage(page).then(
    (pdfPage) => {
      if (!isCurrent()) {
        return;
      }
      // Rotation is only known once the page loads; from here on the bbox is
      // in the page frame, as the highlight overlay draws it.
      const bbox =
        frame === "displayed" ? displayedBBoxToPageBBox(pdfPage, requestedBbox) : requestedBbox;
      // Precise path uses live DOM; fall back to pdf.js when the page view
      // isn't ready yet (no fit then: the region's size is unknown).
      const scrolled =
        (fit !== null && zoomToRegion(viewer, page, bbox, fit)) ||
        scrollBboxToOffset(viewer, page, bbox, topOffset);
      if (!scrolled) {
        const destArray = bboxToPdfDestArray(pdfPage, bbox);
        viewer.scrollPageIntoView({
          pageNumber: page,
          destArray,
          allowNegativeOffset: false,
        });
      }
      setHighlight({ page, bbox, fading: false, fadeDurationMs });
    },
    (error: unknown) => {
      if (isDevEnv()) {
        console.warn(
          `[@pageindex/pdf-viewer] scrollToRegion(${page}, …) failed to load page:`,
          error,
        );
      }
    },
  );
}

/**
 * Zoom so a region too small to see fills the viewport (see `fitRegionScale`)
 * and center it both ways. `false` when it does not zoom, so the caller
 * scrolls as usual. The scale setter re-lays the pages out synchronously, so
 * the page view's viewport is re-read after it.
 */
function zoomToRegion(viewer: PDFViewer, page: number, bbox: BBox, fit: ResolvedFit): boolean {
  const container = viewer.container;
  const before = pageViewOf(viewer, page);
  if (!before || !container) {
    return false;
  }
  const scale = fitRegionScale(
    bboxToViewportRect(before.viewport, bbox),
    { width: container.clientWidth, height: container.clientHeight },
    viewer.currentScale,
    fit,
  );
  if (scale === null) {
    return false;
  }
  viewer.currentScale = scale;
  const after = pageViewOf(viewer, page);
  if (!after) {
    return true;
  }
  const rect = bboxToViewportRect(after.viewport, bbox);
  const containerRect = container.getBoundingClientRect();
  const pageRect = after.div.getBoundingClientRect();
  const pageLeft = container.scrollLeft + (pageRect.left - containerRect.left);
  const pageTop = container.scrollTop + (pageRect.top - containerRect.top);
  container.scrollLeft = Math.max(
    0,
    pageLeft + rect.left + rect.width / 2 - container.clientWidth / 2,
  );
  container.scrollTop = Math.max(
    0,
    pageTop + rect.top + rect.height / 2 - container.clientHeight / 2,
  );
  return true;
}

function pageViewOf(
  viewer: PDFViewer,
  page: number,
): { div: HTMLElement; viewport: import("./lib/pdfjs").PageViewport } | null {
  const pageView = viewer.getPageView(page - 1) as
    | { div?: HTMLElement; viewport?: import("./lib/pdfjs").PageViewport }
    | undefined;
  return pageView?.div && pageView.viewport
    ? { div: pageView.div, viewport: pageView.viewport }
    : null;
}

function scrollBboxToOffset(
  viewer: PDFViewer,
  page: number,
  bbox: BBox,
  topOffset: number,
): boolean {
  const pageView = viewer.getPageView(page - 1) as
    | { div?: HTMLElement; viewport?: import("./lib/pdfjs").PageViewport }
    | undefined;
  const pageDiv = pageView?.div;
  const pageViewport = pageView?.viewport;
  const container = viewer.container;
  if (!pageDiv || !pageViewport || !container) {
    return false;
  }
  const bboxRect = bboxToViewportRect(pageViewport, bbox);
  const containerRect = container.getBoundingClientRect();
  const pageRect = pageDiv.getBoundingClientRect();
  const pageContentTop = container.scrollTop + (pageRect.top - containerRect.top);
  const target = Math.max(0, pageContentTop + bboxRect.top - topOffset);
  container.scrollTop = target;
  return true;
}

// Precedence: explicit px → ratio × viewer height → 0.
function resolveTopOffset(
  viewer: PDFViewer,
  topOffsetPx: number | undefined,
  topOffsetRatio: number | undefined,
): number {
  if (typeof topOffsetPx === "number") {
    return Math.max(0, topOffsetPx);
  }
  if (typeof topOffsetRatio === "number" && topOffsetRatio > 0) {
    const height = viewer.container.clientHeight;
    return Math.max(0, Math.round(height * topOffsetRatio));
  }
  return 0;
}

function warnOnDefaultPlusCurrent(
  defaultPage: number | undefined,
  currentPage: number | undefined,
  warnedRef: { current: boolean },
): void {
  if (!isDevEnv()) {
    return;
  }
  if (defaultPage == null || currentPage == null) {
    return;
  }
  if (warnedRef.current) {
    return;
  }
  warnedRef.current = true;
  console.warn(
    "[@pageindex/pdf-viewer] Both `defaultPage` and `currentPage` were provided. " +
      "`currentPage` takes precedence; `defaultPage` is ignored. Use one or the other.",
  );
}

function warnOnMixedMode(currentPage: number | undefined, warnedRef: { current: boolean }): void {
  if (!isDevEnv()) {
    return;
  }
  if (currentPage == null) {
    return;
  }
  if (warnedRef.current) {
    return;
  }
  warnedRef.current = true;
  console.warn(
    "[@pageindex/pdf-viewer] `ref.goToPage()` was called while `currentPage` is " +
      "controlled. The viewer will jump, but the parent must keep its " +
      "`currentPage` state in sync via `onPageChange` to avoid surprises.",
  );
}
