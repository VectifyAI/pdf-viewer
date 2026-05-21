import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { useCallback, useRef, useSyncExternalStore } from "react";

/**
 * Snapshot of the pdf.js viewer's view-related state that backs the
 * `PdfContextValue` consumers see. Kept narrow — only fields that toolbar
 * subcomponents (`PdfViewer.PageIndicator`, `ZoomControls`, `RotationControl`)
 * actually display or write to are tracked here.
 */
export interface ViewerState {
  currentPage: number;
  totalPages: number;
  zoom: number;
  rotation: 0 | 90 | 180 | 270;
}

const INITIAL_STATE: ViewerState = {
  currentPage: 0,
  totalPages: 0,
  zoom: 1,
  rotation: 0,
};

interface ScaleChangingEvent {
  scale?: number;
}

interface RotationChangingEvent {
  pagesRotation?: number;
}

interface PageChangingEvent {
  pageNumber?: number;
}

/**
 * Mirror the pdf.js viewer's view state into a React snapshot, **without**
 * scheduling a follow-up setState during the initial subscribe step.
 *
 * Implemented on top of `useSyncExternalStore` so React reads the latest
 * snapshot from the live viewer at commit time:
 *
 *   - `subscribe(notify)` wires up the four pdf.js event listeners; each
 *     emission calls `notify()` to invalidate React's cache. The store
 *     itself bumps a per-viewer version counter so consecutive snapshots
 *     are object-equal when no event has fired.
 *   - `getSnapshot()` reads the viewer's properties on demand. The cached
 *     snapshot is held in a ref keyed by the version counter; this keeps
 *     `useSyncExternalStore` happy (it asserts referential stability across
 *     calls within the same notification window).
 *
 * The "no extra setState" property is critical for short-lived tests: when
 * pdfViewer transitions from `null` to a real instance, the commit that
 * mounts the canvas host is the same commit that lights up this snapshot
 * — there is no follow-up React work that could outlive the test's `await
 * waitFor` and run after Vitest tears down jsdom.
 */
export function useViewerState(pdfViewer: PDFViewer | null): ViewerState {
  // Cache the last returned snapshot so `getSnapshot()` is referentially
  // stable when nothing has changed. We track the cache by viewer instance
  // and by a notification counter — pdf.js does not provide an external
  // version, so we increment one ourselves inside `subscribe`.
  const cacheRef = useRef<{
    viewer: PDFViewer | null;
    version: number;
    snapshot: ViewerState;
  }>({ viewer: null, version: -1, snapshot: INITIAL_STATE });
  const versionRef = useRef(0);

  const subscribe = useCallback(
    (notify: () => void) => {
      if (!pdfViewer) {
        return () => {
          // Nothing to clean up — we never subscribed.
        };
      }
      const eventBus = pdfViewer.eventBus;
      const handleAny = () => {
        versionRef.current += 1;
        notify();
      };
      const handlePageChanging = (evt: PageChangingEvent) => {
        if (typeof evt?.pageNumber === "number") {
          handleAny();
        }
      };
      const handlePagesLoaded = () => {
        handleAny();
      };
      const handleScaleChanging = (evt: ScaleChangingEvent) => {
        if (typeof evt?.scale === "number" && Number.isFinite(evt.scale)) {
          handleAny();
        }
      };
      const handleRotationChanging = (evt: RotationChangingEvent) => {
        if (typeof evt?.pagesRotation === "number") {
          handleAny();
        }
      };
      eventBus.on("pagechanging", handlePageChanging);
      eventBus.on("pagesloaded", handlePagesLoaded);
      eventBus.on("scalechanging", handleScaleChanging);
      eventBus.on("rotationchanging", handleRotationChanging);
      return () => {
        eventBus.off("pagechanging", handlePageChanging);
        eventBus.off("pagesloaded", handlePagesLoaded);
        eventBus.off("scalechanging", handleScaleChanging);
        eventBus.off("rotationchanging", handleRotationChanging);
      };
    },
    [pdfViewer],
  );

  const getSnapshot = useCallback((): ViewerState => {
    if (!pdfViewer) {
      return INITIAL_STATE;
    }
    const cache = cacheRef.current;
    // Reuse the cached snapshot as long as the viewer instance and the
    // notification counter both match. This is what makes the hook safe
    // for `useSyncExternalStore`, which requires consecutive `getSnapshot`
    // calls to return `===`-equal values when no `subscribe` notification
    // has fired in between.
    if (cache.viewer === pdfViewer && cache.version === versionRef.current) {
      return cache.snapshot;
    }
    const next = readViewerSnapshot(pdfViewer);
    cacheRef.current = {
      viewer: pdfViewer,
      version: versionRef.current,
      snapshot: next,
    };
    return next;
  }, [pdfViewer]);

  return useSyncExternalStore(subscribe, getSnapshot, getInitialSnapshot);
}

/**
 * `useSyncExternalStore`'s third argument is the server-rendering snapshot —
 * we share `INITIAL_STATE` because the viewer is unavailable during SSR by
 * definition.
 */
function getInitialSnapshot(): ViewerState {
  return INITIAL_STATE;
}

/**
 * Read the viewer's current view state directly. Pulled out so the cache
 * miss path stays a single readable function rather than inlined inside
 * the `getSnapshot` closure.
 */
function readViewerSnapshot(pdfViewer: PDFViewer): ViewerState {
  return {
    currentPage: pdfViewer.currentPageNumber || 0,
    totalPages: pdfViewer.pagesCount || 0,
    zoom: pdfViewer.currentScale || 1,
    rotation: normalizeRotation(pdfViewer.pagesRotation),
  };
}

/**
 * Coerce an unknown rotation value into the closed `0 | 90 | 180 | 270` set.
 * Defaults to `0` for anything outside the recognized values — pdf.js never
 * emits arbitrary rotations, but defensive coercion keeps the public type
 * sound.
 */
function normalizeRotation(value: unknown): 0 | 90 | 180 | 270 {
  if (value === 90 || value === 180 || value === 270) {
    return value;
  }
  return 0;
}
