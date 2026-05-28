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
 * How pages are laid out vertically. Maps to pdf.js's `ScrollMode` numeric
 * enum — string values stay in the public API for readability.
 */
export type ScrollMode = "vertical" | "horizontal" | "wrapped" | "page";

/**
 * Page-spread layout. Maps to pdf.js's `SpreadMode` numeric enum.
 *
 * - `"none"` — one page at a time.
 * - `"odd"` — pages 1, 2-3, 4-5, … (cover-on-right convention).
 * - `"even"` — pages 1-2, 3-4, … (cover-on-left convention).
 */
export type SpreadMode = "none" | "odd" | "even";

/**
 * Bytes downloaded against total. `total` is `0` when the server doesn't
 * send a `Content-Length` header; treat it as "unknown" in that case.
 */
export interface LoadProgress {
  loaded: number;
  total: number;
}

const SCROLL_MODE_INT: Record<ScrollMode, number> = {
  vertical: 0,
  horizontal: 1,
  wrapped: 2,
  page: 3,
};
const SCROLL_MODE_STR: Record<number, ScrollMode> = {
  0: "vertical",
  1: "horizontal",
  2: "wrapped",
  3: "page",
};
const SPREAD_MODE_INT: Record<SpreadMode, number> = { none: 0, odd: 1, even: 2 };
const SPREAD_MODE_STR: Record<number, SpreadMode> = { 0: "none", 1: "odd", 2: "even" };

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
  scrollMode: ScrollMode;
  spreadMode: SpreadMode;
  isLoading: boolean;
  /** `null` before the first progress event fires (or with `data:` URLs). */
  loadProgress: LoadProgress | null;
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
  setScrollMode: (mode: ScrollMode) => void;
  setSpreadMode: (mode: SpreadMode) => void;
}

export interface InternalPdfStoreApi {
  attachViewer: (viewer: PDFViewer) => void;
  detachViewer: () => void;
  setIsLoading: (isLoading: boolean) => void;
  setLoadProgress: (progress: LoadProgress | null) => void;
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
  scrollMode: "vertical",
  spreadMode: "none",
  isLoading: true,
  loadProgress: null,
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
interface ModeChangingEvent {
  mode?: number;
}

/** One store per `<PdfViewer />` mount; never shared across instances. */
export function createPdfStore(): PdfStore & InternalPdfStoreApi {
  let state: PdfStoreState = INITIAL_STATE;
  const listeners = new Set<() => void>();
  let viewer: PDFViewer | null = null;
  let detachListeners: (() => void) | null = null;

  function setState(patch: Partial<PdfStoreState>): void {
    // pdf.js sometimes re-emits identical values; shallow-compare to suppress
    // no-op rerenders. `loadProgress` carries a fresh object reference each
    // tick, so a special-case deep-compare keeps progress streams cheap.
    let changed = false;
    for (const key of Object.keys(patch) as (keyof PdfStoreState)[]) {
      if (key === "loadProgress") {
        const prev = state.loadProgress;
        const next = patch.loadProgress as LoadProgress | null | undefined;
        if (prev === next) continue;
        if (
          prev !== null &&
          next !== null &&
          next !== undefined &&
          prev.loaded === next.loaded &&
          prev.total === next.total
        ) {
          continue;
        }
        changed = true;
        break;
      }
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

  function readViewerSnapshot(v: PDFViewer): Omit<PdfStoreState, "isLoading" | "loadProgress"> {
    return {
      currentPage: v.currentPageNumber || 0,
      totalPages: v.pagesCount || 0,
      zoom: v.currentScale || 1,
      zoomMode: inferZoomMode(v.currentScaleValue),
      rotation: normalizeRotation(v.pagesRotation),
      scrollMode: SCROLL_MODE_STR[v.scrollMode] ?? "vertical",
      spreadMode: SPREAD_MODE_STR[v.spreadMode] ?? "none",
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
      if (!viewer || !Number.isInteger(page)) {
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
    setScrollMode(mode) {
      if (!viewer) return;
      const int = SCROLL_MODE_INT[mode];
      if (int === undefined) return;
      viewer.scrollMode = int;
    },
    setSpreadMode(mode) {
      if (!viewer) return;
      const int = SPREAD_MODE_INT[mode];
      if (int === undefined) return;
      viewer.spreadMode = int;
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
        // pdf.js emits this event for every scale change — including the
        // container-resize handler re-applying a keyword — so deriving
        // mode from `presetValue` here keeps the label correct without
        // any extra bookkeeping.
        const mode: ZoomMode = isNamedZoomMode(evt.presetValue) ? evt.presetValue : "custom";
        setState({ zoom: evt.scale, zoomMode: mode });
      };
      const handleRotation = (evt: RotationChangingEvent) => {
        if (typeof evt?.pagesRotation === "number") {
          setState({ rotation: normalizeRotation(evt.pagesRotation) });
        }
      };
      const handleScrollMode = (evt: ModeChangingEvent) => {
        const m = typeof evt?.mode === "number" ? SCROLL_MODE_STR[evt.mode] : undefined;
        if (m) setState({ scrollMode: m });
      };
      const handleSpreadMode = (evt: ModeChangingEvent) => {
        const m = typeof evt?.mode === "number" ? SPREAD_MODE_STR[evt.mode] : undefined;
        if (m) setState({ spreadMode: m });
      };
      eventBus.on("pagechanging", handlePage);
      eventBus.on("pagesloaded", handlePagesLoaded);
      eventBus.on("scalechanging", handleScale);
      eventBus.on("rotationchanging", handleRotation);
      eventBus.on("scrollmodechanged", handleScrollMode);
      eventBus.on("spreadmodechanged", handleSpreadMode);

      detachListeners = () => {
        eventBus.off("pagechanging", handlePage);
        eventBus.off("pagesloaded", handlePagesLoaded);
        eventBus.off("scalechanging", handleScale);
        eventBus.off("rotationchanging", handleRotation);
        eventBus.off("scrollmodechanged", handleScrollMode);
        eventBus.off("spreadmodechanged", handleSpreadMode);
      };
    },
    detachViewer() {
      if (detachListeners) {
        detachListeners();
        detachListeners = null;
      }
      viewer = null;
      // `isLoading` and `loadProgress` are owned by the document effect,
      // not the viewer.
      setState({
        currentPage: 0,
        totalPages: 0,
        zoom: 1,
        zoomMode: "auto",
        rotation: 0,
        scrollMode: "vertical",
        spreadMode: "none",
      });
    },
    setIsLoading(isLoading) {
      setState({ isLoading });
    },
    setLoadProgress(progress) {
      setState({ loadProgress: progress });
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
