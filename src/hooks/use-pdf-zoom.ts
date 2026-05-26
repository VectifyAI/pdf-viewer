import type { NamedZoomMode, ZoomMode } from "../context/pdf-store";
import { usePdfSelector, usePdfStore } from "./use-pdf-store";

/** Zoom state. Rerenders only on scale or mode change. */
export function usePdfZoom(): {
  zoom: number;
  zoomMode: ZoomMode;
  setZoom: (zoom: number) => void;
  setZoomMode: (mode: NamedZoomMode) => void;
} {
  const zoom = usePdfSelector((s) => s.zoom);
  const zoomMode = usePdfSelector((s) => s.zoomMode);
  const store = usePdfStore();
  return { zoom, zoomMode, setZoom: store.setZoom, setZoomMode: store.setZoomMode };
}
