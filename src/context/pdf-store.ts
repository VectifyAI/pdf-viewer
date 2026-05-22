import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";

/**
 * Snapshot of the pdf.js viewer's view-related state, plus the document
 * loading flag. This is the shape every consumer hook reads through a
 * selector.
 *
 * The store is the single source of truth for React; pdf.js itself owns the
 * actual viewer state, and the store mirrors it via an event-bus
 * subscription (see {@link createPdfStore}'s `attachViewer`).
 */
export interface PdfStoreState {
  /** 1-based current page reported by the viewer, or `0` before load. */
  currentPage: number;
  /** Total page count reported by the viewer, or `0` before load. */
  totalPages: number;
  /** Current zoom factor; `1` = 100%. */
  zoom: number;
  /** Current rotation; multiples of 90 only. */
  rotation: 0 | 90 | 180 | 270;
  /** `true` while the document is still loading. */
  isLoading: boolean;
}

/**
 * External API exposed to consumers (via context). Drives writes through
 * pdf.js, which re-emits events that the store consumes — keeping the
 * imperative handle and React state in lock-step automatically.
 *
 * Setters are no-ops when no viewer is attached yet (document still loading).
 */
export interface PdfStore {
  getState: () => PdfStoreState;
  /** Subscribe to any state change. Returns an unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
  /** Jump to the given 1-based page. Out-of-range values are ignored. */
  setPage: (page: number) => void;
  /** Set zoom factor (`1` = 100%). Non-finite/<=0 values are ignored. */
  setZoom: (zoom: number) => void;
  /** Set page rotation; only multiples of 90 are accepted. */
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
}

/**
 * Internal API used by `<PdfViewerSession />` to wire the store up to a live
 * pdf.js viewer instance and to the document-loading state. Not exposed to
 * consumers — this is what makes the store the canonical mirror of pdf.js.
 */
export interface InternalPdfStoreApi {
  /**
   * Wire the store to a live pdf.js viewer. Reads the viewer's current
   * page/zoom/rotation synchronously and subscribes to event-bus updates.
   * Must be paired with {@link detachViewer} on teardown.
   */
  attachViewer: (viewer: PDFViewer) => void;
  /** Disconnect from the viewer (cleanup on unmount or remount). */
  detachViewer: () => void;
  /** Drive the `isLoading` flag from the document loading effect. */
  setIsLoading: (isLoading: boolean) => void;
}

/**
 * Initial state before any viewer is attached. Exposed for selectors that
 * need a server-rendering snapshot (`useSyncExternalStore`'s third arg).
 */
export const INITIAL_STATE: PdfStoreState = {
  currentPage: 0,
  totalPages: 0,
  zoom: 1,
  rotation: 0,
  isLoading: true,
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
 * Create a fresh store. One store per `<PdfViewer />` mount — never shared
 * across instances. Returns the public {@link PdfStore} merged with the
 * internal API; the session uses both, consumer code only sees `PdfStore`.
 */
export function createPdfStore(): PdfStore & InternalPdfStoreApi {
  let state: PdfStoreState = INITIAL_STATE;
  const listeners = new Set<() => void>();
  let viewer: PDFViewer | null = null;
  // Detach handle for the currently-attached viewer's event listeners. Stored
  // separately from `viewer` so re-attaching cleanly tears down old hooks even
  // if the caller forgot to detach first.
  let detachListeners: (() => void) | null = null;

  function setState(patch: Partial<PdfStoreState>): void {
    // Only notify when at least one field actually changed. Shallow compare
    // against the previous snapshot keeps no-op events (pdf.js sometimes
    // re-emits with identical values) from cascading into rerenders.
    let changed = false;
    for (const key of Object.keys(patch) as (keyof PdfStoreState)[]) {
      if (patch[key] !== state[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) {
      return;
    }
    state = { ...state, ...patch };
    for (const listener of listeners) {
      listener();
    }
  }

  function readViewerSnapshot(v: PDFViewer): Omit<PdfStoreState, "isLoading"> {
    return {
      currentPage: v.currentPageNumber || 0,
      totalPages: v.pagesCount || 0,
      zoom: v.currentScale || 1,
      rotation: normalizeRotation(v.pagesRotation),
    };
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setPage(page) {
      if (!viewer || !Number.isFinite(page)) {
        return;
      }
      const total = viewer.pagesCount;
      if (page < 1 || (total > 0 && page > total)) {
        return;
      }
      viewer.currentPageNumber = page;
    },
    setZoom(zoom) {
      if (!viewer || !Number.isFinite(zoom) || zoom <= 0) {
        return;
      }
      viewer.currentScale = zoom;
    },
    setRotation(rotation) {
      if (!viewer) {
        return;
      }
      if (rotation !== 0 && rotation !== 90 && rotation !== 180 && rotation !== 270) {
        return;
      }
      viewer.pagesRotation = rotation;
    },
    attachViewer(v) {
      // Tear down any previous subscription before swapping. Defensive — the
      // session always detaches first, but a remount race could in theory
      // attach twice.
      if (detachListeners) {
        detachListeners();
        detachListeners = null;
      }
      viewer = v;
      setState(readViewerSnapshot(v));

      const eventBus = v.eventBus;
      const handlePage = (evt: PageChangingEvent) => {
        if (typeof evt?.pageNumber === "number") {
          setState({ currentPage: evt.pageNumber });
        }
      };
      const handlePagesLoaded = () => {
        setState({ totalPages: v.pagesCount || 0 });
      };
      const handleScale = (evt: ScaleChangingEvent) => {
        if (typeof evt?.scale === "number" && Number.isFinite(evt.scale)) {
          setState({ zoom: evt.scale });
        }
      };
      const handleRotation = (evt: RotationChangingEvent) => {
        if (typeof evt?.pagesRotation === "number") {
          setState({ rotation: normalizeRotation(evt.pagesRotation) });
        }
      };
      eventBus.on("pagechanging", handlePage);
      eventBus.on("pagesloaded", handlePagesLoaded);
      eventBus.on("scalechanging", handleScale);
      eventBus.on("rotationchanging", handleRotation);

      detachListeners = () => {
        eventBus.off("pagechanging", handlePage);
        eventBus.off("pagesloaded", handlePagesLoaded);
        eventBus.off("scalechanging", handleScale);
        eventBus.off("rotationchanging", handleRotation);
      };
    },
    detachViewer() {
      if (detachListeners) {
        detachListeners();
        detachListeners = null;
      }
      viewer = null;
      // Reset view fields so a follow-up mount with a new document starts
      // from a clean baseline. `isLoading` is owned by the document effect,
      // not the viewer attachment, so leave it untouched.
      setState({ currentPage: 0, totalPages: 0, zoom: 1, rotation: 0 });
    },
    setIsLoading(isLoading) {
      setState({ isLoading });
    },
  };
}

/**
 * Coerce an unknown rotation value into the closed `0 | 90 | 180 | 270` set.
 * pdf.js never emits arbitrary rotations, but defensive coercion keeps the
 * public type sound.
 */
function normalizeRotation(value: unknown): 0 | 90 | 180 | 270 {
  if (value === 90 || value === 180 || value === 270) {
    return value;
  }
  return 0;
}
