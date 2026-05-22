import { getDocument, type PDFDocumentProxy } from "pdfjs-dist";
import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { useCallback, useImperativeHandle, useMemo, useRef, useState } from "react";

import { HighlightOverlay } from "./components/highlight-overlay";
import { PageIndicator } from "./components/page-indicator";
import { PdfCanvasHost } from "./components/pdf-canvas-host";
import { PdfSkeleton } from "./components/pdf-skeleton";
import { RotationControl } from "./components/rotation-control";
import { Toolbar } from "./components/toolbar";
import { ZoomControls } from "./components/zoom-controls";
import { type PdfContextValue, PdfProvider } from "./context/pdf-context";
import { useControlledPage } from "./hooks/use-controlled-page";
import { useMountEffect } from "./hooks/use-mount-effect";
import { useViewerState } from "./hooks/use-viewer-state";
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
 * pdf.js's `getDocument`, scoped to one `url`. P3 introduces a single-region
 * highlight pipeline (`scrollToRegion` / `clearHighlight`) on top of P2's
 * three-mode page control. P5 wires `usePdfContext` into the same provider
 * that backs the imperative handle, so the optional toolbar subcomponents
 * (`PdfViewer.Toolbar`, ...) always observe the same state as the ref API.
 */
export function PdfViewer(props: PdfViewerProps) {
  if (!props.url) {
    // No URL → render an empty container, but still wire up an imperative
    // handle so consumers that hold a `ref` get the documented "0 before
    // load" contract (`getCurrentPage` / `getTotalPages` return 0) instead
    // of `null`. `goToPage` and the highlight methods are all no-ops in this
    // branch — there is no viewer to land on. We still provide an empty
    // context so any `PdfViewer.Toolbar` rendered in this branch (e.g. via
    // a layout that always mounts the toolbar) does not throw.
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
  // controlled-page hook, never via remount. Likewise the highlight pipeline
  // is state-only — toggling highlights must never tear the viewer down.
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
        // No document loaded — there is no page to scroll to and no surface
        // to render an overlay on.
      },
      clearHighlight: () => {
        // No highlight could have been set on an empty viewer.
      },
      setRotation: () => {
        // No viewer yet — rotation has nothing to apply against.
      },
      setZoom: () => {
        // No viewer yet — zoom has nothing to apply against.
      },
    }),
    [],
  );

  // Provide an inert context so `<PdfViewer.Toolbar />` placed inside a
  // url-less viewer (e.g. by a layout that always mounts the toolbar) does
  // not throw on `usePdfContext()`. All setters are no-ops; `isLoading` is
  // `false` because there is nothing in flight — the viewer is intentionally
  // empty, not loading.
  const value = useMemo<PdfContextValue>(
    () => ({
      currentPage: 0,
      totalPages: 0,
      zoom: 1,
      rotation: 0,
      setPage: NOOP,
      setZoom: NOOP,
      setRotation: NOOP,
      isLoading: false,
    }),
    [],
  );

  return (
    <PdfProvider value={value}>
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
  onLoadSuccess,
  onLoadError,
  onPageChange,
  onTotalPagesChange,
  onScroll,
  ref,
  children,
}: PdfViewerSessionProps) {
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);
  // The viewer instance is bubbled up by `PdfCanvasHost.onViewerReady`. We
  // store it as state (not ref) so React re-renders the consumers — like the
  // controlled-page hook and the highlight overlay — once the viewer is real,
  // without anyone having to poll.
  const [pdfViewer, setPdfViewer] = useState<PDFViewer | null>(null);
  // Single-region highlight. P3 replaces the previous highlight on each
  // `scrollToRegion` call; multi-region support is explicitly out of scope.
  const [highlight, setHighlight] = useState<HighlightState | null>(null);

  // Per-instance warning guards. Refs (not state) — the warning is a one-shot
  // side effect on the dev console; we never want a re-render to be triggered
  // by tripping them, and we never want them to suppress between mounts.
  const defaultPlusCurrentWarnedRef = useRef(false);
  const mixedModeWarnedRef = useRef(false);
  warnOnDefaultPlusCurrent(defaultPage, currentPage, defaultPlusCurrentWarnedRef);

  // Highlight default refs. Reading via ref at call-time keeps the imperative
  // handle stable across prop changes — the alternative (adding props to the
  // handle's deps array) would re-create the handle on every render and
  // defeat the point of useImperativeHandle.
  const highlightAutoFadeMsRef = useRef(highlightAutoFadeMs);
  highlightAutoFadeMsRef.current = highlightAutoFadeMs;
  const highlightFadeDurationMsRef = useRef(highlightFadeDurationMs);
  highlightFadeDurationMsRef.current = highlightFadeDurationMs;
  const highlightTopOffsetRef = useRef(highlightTopOffset);
  highlightTopOffsetRef.current = highlightTopOffset;
  const highlightTopOffsetRatioRef = useRef(highlightTopOffsetRatio);
  highlightTopOffsetRatioRef.current = highlightTopOffsetRatio;

  // Two-stage fade timers: `fadeStart` flips `fading: true` to drive the
  // opacity transition; `fadeEnd` unmounts the overlay once the transition
  // has had time to play. Both are cleared on every new `scrollToRegion`
  // call, on `clearHighlight`, and on unmount.
  //
  // `clearFadeTimers` is wrapped in a ref so the imperative handle's deps
  // array stays narrow — the function reads only ref-stored timer handles,
  // so there is no stale-closure risk, and adding it to the handle's deps
  // would rebuild the handle on every render for no semantic gain.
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
    // One-shot version sanity check. Internally guarded so a remount storm
    // can never emit more than one warning per process.
    checkPdfjsVersion();

    let cancelled = false;
    const loadingTask = getDocument(url);

    loadingTask.promise.then(
      (doc) => {
        if (cancelled) {
          // Effect cleanup ran first; release the document we just got.
          doc.destroy();
          return;
        }
        setPdfDocument(doc);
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
      // `destroy()` is safe to call before or after the promise resolves; it
      // also tears down the worker side-channel for this loading task.
      loadingTask.destroy().catch(() => {
        // Swallow destroy errors during cleanup — nothing for the caller to
        // act on at this point.
      });
    };
  });

  const controller = useControlledPage({
    pdfViewer,
    currentPage,
    defaultPage,
    onPageChange,
    onTotalPagesChange,
  });

  // The imperative handle reads the latest `currentPage` through a ref so it
  // can decide whether the parent is in controlled mode at call time without
  // tearing down and rebuilding the handle on every page change.
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;

  // Stable ref pointers for the highlight pipeline so the imperative handle
  // can call into a moving target (viewer instance + setState) without
  // depending on either in its memo identity.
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
        // assertBBox throws synchronously in dev for malformed input; we let
        // the throw propagate so the caller sees a precise error in their
        // own try/catch context instead of a delayed warning. In production
        // the assert clamps + warns but still throws to keep the
        // type-narrowing sound.
        assertBBox(bbox);
        const viewer = pdfViewerRef.current;
        if (!viewer) {
          // Document still loading; the contract says "safe before load",
          // which we interpret as a no-op for the scroll part. We don't
          // queue the request because the viewer's page count is unknown,
          // so we cannot validate `page` against bounds yet.
          return;
        }
        // Any previously-armed fade is now stale — the new highlight starts
        // its own fade lifecycle (or stays put if neither prop nor call
        // requests one).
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
        applyRotation(pdfViewerRef.current, rotation);
      },
      setZoom: (scale) => {
        applyZoom(pdfViewerRef.current, scale);
      },
    }),
    // The handle is intentionally stable across page / highlight changes.
    // `controller`'s own methods are `useCallback`-stable per pdfViewer
    // instance; `currentPage` is read via ref at call time; the viewer is
    // read via `pdfViewerRef.current`.
    [controller],
  );

  // Mirror the viewer's view state into React so subcomponents render against
  // it. The hook subscribes to pdf.js's event bus; events are the only way
  // pdf.js notifies the outside world about scale/rotation/page changes,
  // which keeps the context strictly downstream of the viewer instance —
  // i.e. there is exactly one source of truth.
  const viewerState = useViewerState(pdfViewer);

  // Setters drive the viewer instance directly. Because pdf.js then re-emits
  // the corresponding event, the snapshot above updates on the next render —
  // the imperative handle and these setters share the same write path.
  //
  // `setPage` forwards directly to `controller.goToPage`. The controller
  // function is `useCallback`-stable per `pdfViewer` instance, so binding to
  // it (rather than wrapping in another `useCallback([controller])`) avoids
  // a churning identity that would invalidate the context value on every
  // render — the `controller` object itself is a fresh shape per render even
  // though its members are stable. The zoom / rotation setters do not depend
  // on the controller; they read the viewer through a ref so the callbacks
  // are stable for the lifetime of the session.
  const setPage = controller.goToPage;
  const setZoom = useCallback((scale: number) => {
    applyZoom(pdfViewerRef.current, scale);
  }, []);
  const setRotation = useCallback((rotation: 0 | 90 | 180 | 270) => {
    applyRotation(pdfViewerRef.current, rotation);
  }, []);

  const contextValue = useMemo<PdfContextValue>(
    () => ({
      currentPage: viewerState.currentPage,
      totalPages: viewerState.totalPages,
      zoom: viewerState.zoom,
      rotation: viewerState.rotation,
      setPage,
      setZoom,
      setRotation,
      isLoading: pdfDocument === null,
    }),
    [viewerState, setPage, setZoom, setRotation, pdfDocument],
  );

  const containerClassName = [CONTAINER_BASE_CLASS, className].filter(Boolean).join(" ");

  if (!pdfDocument) {
    // Hold the viewport open while the document is in flight. Mounting
    // `PdfCanvasHost` with a null document was the Phase 1 bug — its mount
    // effect ran once with no doc, and `useMountEffect` would not re-run when
    // the doc resolved later, leaving pdf.js with nothing to render. Deferring
    // the mount until the document is ready means `PdfCanvasHost`'s mount
    // effect always sees a real `PDFDocumentProxy`.
    //
    // P4 swaps the previous empty `<div aria-busy />` for an actual loading
    // skeleton. Consumers can suppress it by passing their own loading UI
    // through `children` — when `children` is provided we render that instead
    // of the default skeleton, which matches the documented "children may
    // override the default skeleton" contract.
    return (
      <PdfProvider value={contextValue}>
        <div className={containerClassName} aria-busy="true">
          {children !== undefined ? children : <PdfSkeleton />}
        </div>
      </PdfProvider>
    );
  }

  return (
    <PdfProvider value={contextValue}>
      <PdfCanvasHost
        pdfDocument={pdfDocument}
        renderTextLayer={renderTextLayer}
        renderAnnotationLayer={renderAnnotationLayer}
        className={containerClassName}
        onViewerReady={setPdfViewer}
        onScroll={onScroll}
      />
      {highlight ? (
        <HighlightOverlay
          pdfViewer={pdfViewer}
          page={highlight.page}
          bbox={highlight.bbox}
          fading={highlight.fading}
          fadeDurationMs={highlight.fadeDurationMs}
        />
      ) : null}
      {children}
    </PdfProvider>
  );
}

/**
 * Wire up the static subcomponents so consumers can write
 * `<PdfViewer><PdfViewer.Toolbar /></PdfViewer>` without importing each
 * subcomponent name. Each subcomponent is also exported from the package
 * barrel for à-la-carte usage.
 */
PdfViewer.Toolbar = Toolbar;
PdfViewer.ZoomControls = ZoomControls;
PdfViewer.PageIndicator = PageIndicator;
PdfViewer.RotationControl = RotationControl;
PdfViewer.Skeleton = PdfSkeleton;

const NOOP = () => {
  // Intentional no-op; used for the empty-viewer context where setters cannot
  // drive a non-existent viewer instance.
};

/**
 * Push a rotation value into the viewer instance. Pulled out of
 * `useImperativeHandle` and the context setter so both paths share identical
 * validation — keeps the "two writers, one source of truth" invariant honest.
 */
function applyRotation(viewer: PDFViewer | null, rotation: 0 | 90 | 180 | 270): void {
  if (rotation !== 0 && rotation !== 90 && rotation !== 180 && rotation !== 270) {
    return;
  }
  if (!viewer) {
    return;
  }
  viewer.pagesRotation = rotation;
}

/**
 * Push a zoom value into the viewer instance. Same rationale as
 * `applyRotation` — single write path so context-driven and ref-driven zoom
 * changes are indistinguishable to pdf.js.
 */
function applyZoom(viewer: PDFViewer | null, scale: number): void {
  if (!Number.isFinite(scale) || scale <= 0) {
    return;
  }
  if (!viewer) {
    return;
  }
  viewer.currentScale = scale;
}

/**
 * Issue a `scrollPageIntoView` for the bbox and then activate the overlay.
 *
 * Sequencing:
 * 1. Fetch the `PDFPageProxy` to compute a destination in PDF user space.
 *    This is async because pdf.js loads each page lazily; the await is short
 *    (the page is usually warm in the buffer already).
 * 2. Hand the dest array to `pdfViewer.scrollPageIntoView`, which scrolls the
 *    container synchronously on the same frame.
 * 3. Set the highlight state. The overlay component subscribes to
 *    `pagerendered` so it'll lay itself out as soon as pdf.js renders the
 *    target page — which is guaranteed to be triggered by the scroll.
 *
 * The function swallows page-fetch errors with a console.warn rather than
 * crashing the host: a viewer that's mid-tearing down (e.g. the parent
 * unmounted between the call and the page promise resolving) shouldn't take
 * the app with it. The dev warning surfaces the issue at debug time.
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
      // Precise path: compute scrollTop from the live page DOM so the bbox top
      // lands exactly `topOffset` px below the viewport. We CANNOT layer this
      // on top of `scrollPageIntoView` — that anchors at the bbox midpoint
      // (intentional overshoot to avoid clipping when no offset is requested),
      // which leaves the bbox top inside the viewport's overscroll region and
      // a follow-up `scrollTop -= topOffset` lands ~halfway off.
      //
      // Falls back to pdf.js's own scroll path when the page view isn't
      // ready yet (rare — pdf.js creates placeholder divs at `setDocument`).
      const scrolled = scrollBboxToOffset(viewer, page, bbox, topOffset);
      if (!scrolled) {
        const destArray = bboxToPdfDestArray(pdfPage, bbox);
        viewer.scrollPageIntoView({
          pageNumber: page,
          destArray,
          allowNegativeOffset: false,
        });
      }
      // Set the overlay AFTER kicking off the scroll. The overlay subscribes
      // to `pagerendered` and will lay itself out on the next event tick —
      // setting state before the scroll would be racy because pdf.js might
      // tear down the previous page's `.div` before we commit.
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
 * Direct-scroll path for `scrollToRegion`: positions the bbox top at exactly
 * `topOffset` CSS pixels below the viewer's viewport, by writing `scrollTop`
 * once based on live DOM geometry.
 *
 * Returns `true` when the scroll was issued; `false` when the page view's
 * DOM isn't usable yet, signalling the caller to fall back to pdf.js's
 * own `scrollPageIntoView`. In practice this fallback is hit only during
 * very early loads — pdf.js creates placeholder divs for every page in
 * `setDocument`, so they're available on the next microtask.
 */
function scrollBboxToOffset(
  viewer: PDFViewer,
  page: number,
  bbox: BBox,
  topOffset: number,
): boolean {
  // pdf.js indexes `_pages` 0-based.
  const pageView = viewer.getPageView(page - 1) as
    | { div?: HTMLElement; viewport?: import("pdfjs-dist").PageViewport }
    | undefined;
  const pageDiv = pageView?.div;
  const pageViewport = pageView?.viewport;
  const container = viewer.container;
  if (!pageDiv || !pageViewport || !container) {
    return false;
  }
  // bbox top in CSS pixels relative to the page div's top-left corner.
  const bboxRect = bboxToViewportRect(pageViewport, bbox);
  // Where the page div sits in the container's content stream. Using
  // getBoundingClientRect handles any CSS transform pdf.js applies during
  // a zoom transition transparently.
  const containerRect = container.getBoundingClientRect();
  const pageRect = pageDiv.getBoundingClientRect();
  const pageContentTop = container.scrollTop + (pageRect.top - containerRect.top);
  const target = Math.max(0, pageContentTop + bboxRect.top - topOffset);
  container.scrollTop = target;
  return true;
}

/**
 * Resolve the effective top-offset (CSS pixels) for a `scrollToRegion` call.
 *
 * Precedence: explicit `topOffsetPx` (most specific) → `topOffsetRatio` ×
 * viewer height (responsive) → 0 (no offset). The ratio is read at call time
 * against the live `viewer.container.clientHeight` so a resized container
 * always gets a fresh measurement; this is why a pixel value cannot be
 * pre-computed on the React side.
 *
 * Negative results are clamped to 0 — pushing past the document start would
 * land on whitespace and confuse the user.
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

// Guarded per-instance warn for the `defaultPage` + `currentPage` clash. We
// only complain when BOTH are actually supplied; a parent that conditionally
// drops one of them between renders should not see a warning storm.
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
