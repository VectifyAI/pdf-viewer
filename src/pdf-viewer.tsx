import { getDocument, type PDFDocumentProxy } from "pdfjs-dist";
import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { useImperativeHandle, useMemo, useRef, useState } from "react";

import { HighlightOverlay } from "./components/highlight-overlay";
import { PdfCanvasHost } from "./components/pdf-canvas-host";
import { PdfProvider } from "./context/pdf-context";
import { createPdfStore } from "./context/pdf-store";
import { useControlledPage } from "./hooks/use-controlled-page";
import { useMountEffect } from "./hooks/use-mount-effect";
import { assertBBox, bboxToPdfDestArray, bboxToViewportRect } from "./lib/coords";
import { classifyPdfError } from "./lib/errors";
import { isDevEnv } from "./lib/is-dev-env";
import { checkPdfjsVersion } from "./lib/version";
import type { BBox, PdfViewerProps, ScrollToRegionOptions } from "./types";

const CONTAINER_BASE_CLASS = "pdfv-container";
const DEFAULT_FADE_DURATION_MS = 1000;

interface HighlightState {
  page: number;
  bbox: BBox;
  /** Toggle that drives the overlay's `opacity` transition. */
  fading: boolean;
  /** Duration (ms) of the fade transition for this particular highlight. */
  fadeDurationMs: number;
}

/**
 * Public entry point. Renders a single PDF document loaded over HTTP via
 * pdf.js's `getDocument`, scoped to one `url`.
 *
 * Headless surface:
 *  - PDF rendering + scroll virtualization (pdf.js native viewer)
 *  - State subscription via {@link usePdfPage}, {@link usePdfZoom},
 *    {@link usePdfRotation}, {@link usePdfDocument} (granular) or
 *    {@link usePdfContext} (aggregate)
 *  - Imperative control via ref ({@link PdfViewerHandle})
 *  - Block-level highlight pipeline (`scrollToRegion`/`clearHighlight`), with
 *    optional {@link PdfViewerProps.renderHighlight} for custom DOM
 *
 * Everything else — toolbar UI, loading skeleton, highlight visuals — lives
 * in consumer code.
 */
export function PdfViewer(props: PdfViewerProps) {
  if (!props.url) {
    // No URL → render an empty container, but still wire up an imperative
    // handle so consumers that hold a `ref` get the documented "0 before
    // load" contract. We also provide an inert store so any hook called
    // from `children` does not throw.
    return (
      <PdfViewerEmpty ref={props.ref} className={props.className}>
        {props.children}
      </PdfViewerEmpty>
    );
  }

  // Force a clean remount whenever the URL or render-layer flags change. This
  // lets `useMountEffect` inside `PdfViewerSession` stay free of dependency
  // arrays while still reacting to prop changes.
  //
  // Important: `currentPage` is intentionally NOT part of this key. Every page
  // change must NOT destroy/recreate the pdf.js viewer — that would be both
  // visually jarring and a performance disaster. Page control happens via the
  // controlled-page hook, never via remount.
  const sessionKey = [
    props.url,
    props.renderTextLayer === false ? "no-text" : "text",
    props.renderAnnotationLayer === true ? "annot" : "no-annot",
  ].join("|");

  return <PdfViewerSession key={sessionKey} {...props} url={props.url} />;
}

interface PdfViewerEmptyProps extends Pick<PdfViewerProps, "ref" | "className" | "children"> {}

function PdfViewerEmpty({ ref, className, children }: PdfViewerEmptyProps) {
  useImperativeHandle(
    ref,
    () => ({
      goToPage: () => {
        // No viewer yet — nothing to drive.
      },
      getCurrentPage: () => 0,
      getTotalPages: () => 0,
      scrollToRegion: () => {
        // No document loaded — no page to scroll to.
      },
      clearHighlight: () => {
        // No highlight could have been set on an empty viewer.
      },
      setRotation: () => {
        // No viewer yet — nothing to apply against.
      },
      setZoom: () => {
        // No viewer yet — nothing to apply against.
      },
    }),
    [],
  );

  // Inert store so consumer hooks called inside `children` don't throw. All
  // setters are no-ops because there's no viewer to drive; `isLoading` is
  // false because we are intentionally empty, not loading.
  const store = useMemo(() => {
    const s = createPdfStore();
    s.setIsLoading(false);
    return s;
  }, []);

  return (
    <PdfProvider value={store}>
      <div className={[CONTAINER_BASE_CLASS, className].filter(Boolean).join(" ")}>{children}</div>
    </PdfProvider>
  );
}

interface PdfViewerSessionProps extends Omit<PdfViewerProps, "url"> {
  url: string;
}

function PdfViewerSession({
  url,
  className,
  renderTextLayer = true,
  renderAnnotationLayer = false,
  defaultPage,
  currentPage,
  highlightAutoFadeMs,
  highlightFadeDurationMs,
  highlightTopOffset,
  highlightTopOffsetRatio,
  renderHighlight,
  onLoadSuccess,
  onLoadError,
  onPageChange,
  onTotalPagesChange,
  onScroll,
  ref,
  children,
}: PdfViewerSessionProps) {
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);
  const [pdfViewer, setPdfViewer] = useState<PDFViewer | null>(null);
  // Single-region highlight; replaced on each `scrollToRegion` call.
  const [highlight, setHighlight] = useState<HighlightState | null>(null);

  // One store per session — created lazily so `<PdfViewer />` is safe in
  // strict-mode double-invoke.
  const store = useMemo(() => createPdfStore(), []);

  // Per-instance warning guards. Refs (not state) — they emit a one-shot
  // dev-console side effect; we never want a re-render to be triggered by
  // tripping them, and we never want them to suppress between mounts.
  const defaultPlusCurrentWarnedRef = useRef(false);
  const mixedModeWarnedRef = useRef(false);
  warnOnDefaultPlusCurrent(defaultPage, currentPage, defaultPlusCurrentWarnedRef);

  // Highlight default refs. Reading via ref at call-time keeps the imperative
  // handle stable across prop changes.
  const highlightAutoFadeMsRef = useRef(highlightAutoFadeMs);
  highlightAutoFadeMsRef.current = highlightAutoFadeMs;
  const highlightFadeDurationMsRef = useRef(highlightFadeDurationMs);
  highlightFadeDurationMsRef.current = highlightFadeDurationMs;
  const highlightTopOffsetRef = useRef(highlightTopOffset);
  highlightTopOffsetRef.current = highlightTopOffset;
  const highlightTopOffsetRatioRef = useRef(highlightTopOffsetRatio);
  highlightTopOffsetRatioRef.current = highlightTopOffsetRatio;

  // Two-stage fade timers. Cleared on every new scrollToRegion, on
  // clearHighlight, and on unmount.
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
  useMountEffect(() => () => clearFadeTimersRef.current());

  useMountEffect(() => {
    checkPdfjsVersion();

    let cancelled = false;
    const loadingTask = getDocument(url);

    loadingTask.promise.then(
      (doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        setPdfDocument(doc);
        store.setIsLoading(false);
        onLoadSuccess?.(doc.numPages);
      },
      (rawError: unknown) => {
        if (cancelled) {
          return;
        }
        onLoadError?.(classifyPdfError(rawError, url));
      },
    );

    return () => {
      cancelled = true;
      loadingTask.destroy().catch(() => {
        // Swallow destroy errors during cleanup.
      });
    };
  });

  // Attach the store to the live viewer the moment it materialises.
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

  // The imperative handle reads the latest `currentPage` through a ref so it
  // can decide whether the parent is in controlled mode at call time without
  // rebuilding the handle on every page change.
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;

  // Stable ref pointers for the highlight pipeline so the imperative handle
  // can call into a moving target without depending on either in its memo
  // identity.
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
        const fadeAfterMs = options?.autoFadeAfterMs ?? highlightAutoFadeMsRef.current;
        const fadeDurationMs =
          options?.fadeDurationMs ?? highlightFadeDurationMsRef.current ?? DEFAULT_FADE_DURATION_MS;
        const topOffset = resolveTopOffset(
          viewer,
          options?.topOffset ?? highlightTopOffsetRef.current,
          options?.topOffsetRatio ?? highlightTopOffsetRatioRef.current,
        );

        scrollToRegionImpl(viewer, page, bbox, topOffset, fadeDurationMs, setHighlight);

        if (typeof fadeAfterMs === "number" && fadeAfterMs > 0) {
          fadeStartTimerRef.current = setTimeout(() => {
            fadeStartTimerRef.current = null;
            setHighlight((prev) => (prev ? { ...prev, fading: true } : null));
            fadeEndTimerRef.current = setTimeout(() => {
              fadeEndTimerRef.current = null;
              setHighlight(null);
            }, fadeDurationMs);
          }, fadeAfterMs);
        }
      },
      clearHighlight: () => {
        clearFadeTimersRef.current();
        setHighlight(null);
      },
      setRotation: (rotation) => {
        store.setRotation(rotation);
      },
      setZoom: (scale) => {
        store.setZoom(scale);
      },
    }),
    [controller, store],
  );

  const containerClassName = [CONTAINER_BASE_CLASS, className].filter(Boolean).join(" ");

  if (!pdfDocument) {
    // Hold the viewport open while the document is in flight. Headless: no
    // default skeleton — consumers render their own loading state via
    // `children`, or get an empty `aria-busy` container.
    return (
      <PdfProvider value={store}>
        <div className={containerClassName} aria-busy="true">
          {children}
        </div>
      </PdfProvider>
    );
  }

  return (
    <PdfProvider value={store}>
      <PdfCanvasHost
        pdfDocument={pdfDocument}
        renderTextLayer={renderTextLayer}
        renderAnnotationLayer={renderAnnotationLayer}
        className={containerClassName}
        onViewerReady={handleViewerReady}
        onScroll={onScroll}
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
      {children}
    </PdfProvider>
  );
}

/**
 * Issue a `scrollPageIntoView` for the bbox and then activate the overlay.
 * Sequencing:
 * 1. Fetch the `PDFPageProxy` to compute a destination in PDF user space.
 * 2. Hand the dest array to `pdfViewer.scrollPageIntoView`, which scrolls
 *    synchronously.
 * 3. Set the highlight state. The overlay subscribes to `pagerendered` so
 *    it lays itself out on the next event tick.
 *
 * The function swallows page-fetch errors with a console.warn rather than
 * crashing the host.
 */
function scrollToRegionImpl(
  viewer: PDFViewer,
  page: number,
  bbox: BBox,
  topOffset: number,
  fadeDurationMs: number,
  setHighlight: (h: HighlightState | null) => void,
): void {
  const pdfDoc = viewer.pdfDocument;
  if (!pdfDoc) {
    return;
  }
  pdfDoc.getPage(page).then(
    (pdfPage) => {
      // Precise path: compute scrollTop from the live page DOM. Falls back to
      // pdf.js's own scroll path when the page view isn't ready yet.
      const scrolled = scrollBboxToOffset(viewer, page, bbox, topOffset);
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
 * Direct-scroll path for `scrollToRegion`. Returns `true` when the scroll
 * was issued; `false` when the page view's DOM isn't usable yet.
 */
function scrollBboxToOffset(
  viewer: PDFViewer,
  page: number,
  bbox: BBox,
  topOffset: number,
): boolean {
  const pageView = viewer.getPageView(page - 1) as
    | { div?: HTMLElement; viewport?: import("pdfjs-dist").PageViewport }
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

/**
 * Resolve the effective top-offset (CSS pixels) for a `scrollToRegion` call.
 * Precedence: explicit `topOffsetPx` → `topOffsetRatio` × viewer height → 0.
 */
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
