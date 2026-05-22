import { usePdfSelector, usePdfStore } from "./use-pdf-store";

/**
 * Rotation state and control. Subscribes only to `rotation` — rerenders on
 * rotation changes only.
 */
export function usePdfRotation(): {
  rotation: 0 | 90 | 180 | 270;
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
} {
  const rotation = usePdfSelector((s) => s.rotation);
  const store = usePdfStore();
  return { rotation, setRotation: store.setRotation };
}
