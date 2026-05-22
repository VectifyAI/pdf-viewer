import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";

/**
 * Snapshot of pdf.js's view state plus the document loading flag. The store
 * mirrors pdf.js via the event bus (see `attachViewer`); pdf.js remains the
 * authoritative source.
 */
export interface PdfStoreState {
  /** 1-based current page, or `0` before load. */
  currentPage: number;
  /** Total page count, or `0` before load. */
  totalPages: number;
  /** `1` = 100%. */
  zoom: number;
  rotation: 0 | 90 | 180 | 270;
  isLoading: boolean;
}

/**
 * Consumer-facing API. Setters drive pdf.js, which re-emits events the store
 * consumes — handle and React state stay in lock-step. No-ops when no viewer
 * is attached.
 */
export interface PdfStore {
  getState: () => PdfStoreState;
  subscribe: (listener: () => void) => () => void;
  setPage: (page: number) => void;
  setZoom: (zoom: number) => void;
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
}

/** Internal hooks used by `<PdfViewerSession />`. Not exposed publicly. */
export interface InternalPdfStoreApi {
  attachViewer: (viewer: PDFViewer) => void;
  detachViewer: () => void;
  setIsLoading: (isLoading: boolean) => void;
}

/** Exposed as the server snapshot for `useSyncExternalStore`'s third arg. */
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

/** One store per `<PdfViewer />` mount; never shared across instances. */
export function createPdfStore(): PdfStore & InternalPdfStoreApi {
  let state: PdfStoreState = INITIAL_STATE;
  const listeners = new Set<() => void>();
  let viewer: PDFViewer | null = null;
  let detachListeners: (() => void) | null = null;

  function setState(patch: Partial<PdfStoreState>): void {
    // pdf.js sometimes re-emits identical values; shallow-compare to suppress
    // no-op rerenders.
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
      // Defensive: session always detaches first, but a remount race could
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
      // `isLoading` is owned by the document effect, not the viewer.
      setState({ currentPage: 0, totalPages: 0, zoom: 1, rotation: 0 });
    },
    setIsLoading(isLoading) {
      setState({ isLoading });
    },
  };
}

function normalizeRotation(value: unknown): 0 | 90 | 180 | 270 {
  if (value === 90 || value === 180 || value === 270) {
    return value;
  }
  return 0;
}
