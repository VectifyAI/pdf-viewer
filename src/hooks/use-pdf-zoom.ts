import { usePdfSelector, usePdfStore } from "./use-pdf-store";

/** Zoom state. Rerenders only on scale change. */
export function usePdfZoom(): {
  zoom: number;
  setZoom: (zoom: number) => void;
} {
  const zoom = usePdfSelector((s) => s.zoom);
  const store = usePdfStore();
  return { zoom, setZoom: store.setZoom };
}
