import { usePdfDocument } from "./use-pdf-document";
import { usePdfPage } from "./use-pdf-page";
import { usePdfRotation } from "./use-pdf-rotation";
import { usePdfZoom } from "./use-pdf-zoom";

/**
 * Aggregate view of every store field, plus every setter. Convenient for
 * small UIs that read most of the state in one place.
 *
 * Performance note: this hook composes all four granular hooks, so it
 * rerenders whenever **any** of `currentPage / totalPages / zoom / rotation /
 * isLoading` changes. If your component only depends on a subset, prefer
 * `usePdfPage` / `usePdfZoom` / `usePdfRotation` / `usePdfDocument` directly
 * — those isolate rerenders to the field they read.
 */
export interface PdfContextValue {
  currentPage: number;
  totalPages: number;
  zoom: number;
  rotation: 0 | 90 | 180 | 270;
  isLoading: boolean;
  setPage: (page: number) => void;
  setZoom: (zoom: number) => void;
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
}

export function usePdfContext(): PdfContextValue {
  const { currentPage, totalPages, setPage } = usePdfPage();
  const { zoom, setZoom } = usePdfZoom();
  const { rotation, setRotation } = usePdfRotation();
  const { isLoading } = usePdfDocument();
  return {
    currentPage,
    totalPages,
    zoom,
    rotation,
    isLoading,
    setPage,
    setZoom,
    setRotation,
  };
}
