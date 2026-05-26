import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";

/**
 * How the current `zoom` value was produced.
 *
 * - `"auto" | "page-width" | "page-fit" | "page-actual"` — a pdf.js *named*
 *   zoom mode (see {@link PdfStore.setZoomMode}). The `zoom` value tracks
 *   container size: pages reflow automatically when the container resizes.
 * - `"custom"` — a numeric scale set via {@link PdfStore.setZoom}. The
 *   `zoom` value is pinned, but the host's container resize handler scales
 *   it proportionally so the page keeps a stable size *relative to* the
 *   container (otherwise a shrink would force horizontal scrolling).
 */
export type ZoomMode = "auto" | "page-width" | "page-fit" | "page-actual" | "custom";

/** Subset of {@link ZoomMode} accepted by {@link PdfStore.setZoomMode}. */
export type NamedZoomMode = Exclude<ZoomMode, "custom">;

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
  /** How the current {@link zoom} value was produced. See {@link ZoomMode}. */
  zoomMode: ZoomMode;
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
  /** Pin zoom to a specific numeric scale. Switches {@link PdfStoreState.zoomMode} to `"custom"`. */
  setZoom: (zoom: number) => void;
  /**
   * Switch to a pdf.js named zoom mode. The store's `zoom` value then tracks
   * pdf.js's computed scale and reflows with the container.
   */
  setZoomMode: (mode: NamedZoomMode) => void;
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
}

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
  // Pre-attach the viewer hasn't initialised yet; once it mounts,
  // `pagesinit` seeds `currentScaleValue = "auto"` (see `pdf-canvas-host`).
  zoomMode: "auto",
  rotation: 0,
  isLoading: true,
};

interface ScaleChangingEvent {
  scale?: number;
  /**
   * pdf.js sets this to the keyword (`"auto"`, `"page-width"`, …) when the
   * scale was applied via `currentScaleValue = "<keyword>"`, and leaves it
   * `undefined` when the scale came from a numeric assignment. We use that
   * absence/presence to infer {@link ZoomMode}.
   */
  presetValue?: string;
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
      zoomMode: inferZoomMode(v.currentScaleValue),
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
      // Writing the numeric setter makes pdf.js dispatch `scalechanging`
      // *without* `presetValue` — `handleScale` then flips zoomMode to
      // `"custom"`. No need to mutate state here directly.
      viewer.currentScale = zoom;
    },
    setZoomMode(mode) {
      if (!viewer) {
        return;
      }
      if (
        mode !== "auto" &&
        mode !== "page-width" &&
        mode !== "page-fit" &&
        mode !== "page-actual"
      ) {
        return;
      }
      // pdf.js's named-scale setter computes the numeric scale against the
      // current container and dispatches `scalechanging` with `presetValue`
      // set — `handleScale` then mirrors that into zoomMode.
      viewer.currentScaleValue = mode;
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
        if (typeof evt?.scale !== "number" || !Number.isFinite(evt.scale)) {
          return;
        }
        // `presetValue` distinguishes a named-mode scale (`"auto"`, …) from
        // a numeric one — pdf.js sets it iff the scale was applied via
        // `currentScaleValue = "<keyword>"`. The container-resize handler
        // re-applies the same keyword on resize for named modes, so the
        // mode label needs to survive across resize-driven events too.
        const mode: ZoomMode = isNamedZoomMode(evt.presetValue) ? evt.presetValue : "custom";
        setState({ zoom: evt.scale, zoomMode: mode });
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
      setState({ currentPage: 0, totalPages: 0, zoom: 1, zoomMode: "auto", rotation: 0 });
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

function isNamedZoomMode(value: unknown): value is NamedZoomMode {
  return (
    value === "auto" || value === "page-width" || value === "page-fit" || value === "page-actual"
  );
}

/**
 * Infer the {@link ZoomMode} from a pdf.js `currentScaleValue`. pdf.js stores
 * either a keyword string or the numeric scale as a string; we treat anything
 * that parses as a finite number as `"custom"`.
 */
function inferZoomMode(value: unknown): ZoomMode {
  if (isNamedZoomMode(value)) {
    return value;
  }
  return "custom";
}
