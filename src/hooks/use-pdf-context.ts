import type {
  LoadProgress,
  NamedZoomMode,
  ScrollMode,
  SpreadMode,
  ZoomMode,
} from "../context/pdf-store";
import { usePdfDocument } from "./use-pdf-document";
import { usePdfLayout } from "./use-pdf-layout";
import { usePdfLoadProgress } from "./use-pdf-load-progress";
import { usePdfPage } from "./use-pdf-page";
import { usePdfRotation } from "./use-pdf-rotation";
import { usePdfZoom } from "./use-pdf-zoom";

/**
 * Aggregate view of all store fields and setters. Rerenders on ANY field
 * change — for narrower subscriptions, use the granular hooks directly.
 */
export interface PdfContextValue {
  currentPage: number;
  totalPages: number;
  zoom: number;
  zoomMode: ZoomMode;
  rotation: 0 | 90 | 180 | 270;
  scrollMode: ScrollMode;
  spreadMode: SpreadMode;
  isLoading: boolean;
  loadProgress: LoadProgress | null;
  setPage: (page: number) => void;
  setZoom: (zoom: number) => void;
  setZoomMode: (mode: NamedZoomMode) => void;
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
  setScrollMode: (mode: ScrollMode) => void;
  setSpreadMode: (mode: SpreadMode) => void;
}

export function usePdfContext(): PdfContextValue {
  const { currentPage, totalPages, setPage } = usePdfPage();
  const { zoom, zoomMode, setZoom, setZoomMode } = usePdfZoom();
  const { rotation, setRotation } = usePdfRotation();
  const { scrollMode, spreadMode, setScrollMode, setSpreadMode } = usePdfLayout();
  const { isLoading } = usePdfDocument();
  const loadProgress = usePdfLoadProgress();
  return {
    currentPage,
    totalPages,
    zoom,
    zoomMode,
    rotation,
    scrollMode,
    spreadMode,
    isLoading,
    loadProgress,
    setPage,
    setZoom,
    setZoomMode,
    setRotation,
    setScrollMode,
    setSpreadMode,
  };
}
