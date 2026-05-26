import type { NamedZoomMode, ZoomMode } from "../context/pdf-store";
import { usePdfDocument } from "./use-pdf-document";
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
  isLoading: boolean;
  setPage: (page: number) => void;
  setZoom: (zoom: number) => void;
  setZoomMode: (mode: NamedZoomMode) => void;
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
}

export function usePdfContext(): PdfContextValue {
  const { currentPage, totalPages, setPage } = usePdfPage();
  const { zoom, zoomMode, setZoom, setZoomMode } = usePdfZoom();
  const { rotation, setRotation } = usePdfRotation();
  const { isLoading } = usePdfDocument();
  return {
    currentPage,
    totalPages,
    zoom,
    zoomMode,
    rotation,
    isLoading,
    setPage,
    setZoom,
    setZoomMode,
    setRotation,
  };
}
