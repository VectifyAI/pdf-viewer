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
import { assertBBox, bboxToPdfDestArray } from "./lib/coords";
import { classifyPdfError } from "./lib/errors";
import { isDevEnv } from "./lib/is-dev-env";
import { checkPdfjsVersion } from "./lib/version";
import type { BBox, PdfViewerProps } from "./types";

const CONTAINER_BASE_CLASS = "pdfv-container";

interface HighlightState {
  page: number;
  bbox: BBox;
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
      scrollToRegion: (page: number, bbox: BBox) => {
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
        scrollToRegionImpl(viewer, page, bbox, setHighlight);
      },
      clearHighlight: () => {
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
        <HighlightOverlay pdfViewer={pdfViewer} page={highlight.page} bbox={highlight.bbox} />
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
  setHighlight: (h: HighlightState | null) => void,
): void {
  const pdfDoc = viewer.pdfDocument;
  if (!pdfDoc) {
    return;
  }
  pdfDoc.getPage(page).then(
    (pdfPage) => {
      const destArray = bboxToPdfDestArray(pdfPage, bbox);
      viewer.scrollPageIntoView({
        pageNumber: page,
        destArray,
        allowNegativeOffset: false,
      });
      // Set the overlay AFTER kicking off the scroll. The overlay subscribes
      // to `pagerendered` and will lay itself out on the next event tick —
      // setting state before the scroll would be racy because pdf.js might
      // tear down the previous page's `.div` before we commit.
      setHighlight({ page, bbox });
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
