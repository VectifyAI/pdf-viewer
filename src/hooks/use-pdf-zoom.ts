import { usePdfSelector, usePdfStore } from "./use-pdf-store";

/**
 * Zoom state and control. Subscribes only to `zoom` — rerenders on
 * scale changes only, not on page or rotation updates.
 */
export function usePdfZoom(): {
  zoom: number;
  setZoom: (zoom: number) => void;
} {
  const zoom = usePdfSelector((s) => s.zoom);
  const store = usePdfStore();
  return { zoom, setZoom: store.setZoom };
}
