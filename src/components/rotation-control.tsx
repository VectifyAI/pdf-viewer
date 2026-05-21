import { usePdfContext } from "../context/pdf-context";
import { RotateIcon } from "./icons";

interface RotationControlProps {
  /** Extra class on the outermost element. */
  className?: string;
}

/**
 * One-button rotate UI. Each click advances rotation by 90° and wraps at
 * 360° back to 0°.
 *
 * The button is disabled while the document is loading — there is no viewer
 * to rotate against, and we do not want the button to silently no-op on
 * click. Once `isLoading` flips to `false` the button enables and the
 * accessible label includes the current rotation so screen-reader users know
 * the starting state.
 */
export function RotationControl({ className }: RotationControlProps) {
  const { rotation, setRotation, isLoading } = usePdfContext();

  const next = nextRotation(rotation);

  return (
    <button
      type="button"
      className={["pdfv-toolbar-button", "pdfv-rotation-control", className]
        .filter(Boolean)
        .join(" ")}
      data-pdfv-rotation={rotation}
      aria-label={`Rotate clockwise 90 degrees (currently ${rotation}°)`}
      disabled={isLoading}
      onClick={() => setRotation(next)}
    >
      <RotateIcon />
      <span className="pdfv-rotation-control-label">{rotation}°</span>
    </button>
  );
}

/**
 * Advance rotation by 90° with wrap-around. Pulled into a named function
 * (instead of an inline `(rotation + 90) % 360`) so the test can target the
 * `0 → 90 → 180 → 270 → 0` cycle without parsing arithmetic.
 */
function nextRotation(current: 0 | 90 | 180 | 270): 0 | 90 | 180 | 270 {
  if (current === 0) return 90;
  if (current === 90) return 180;
  if (current === 180) return 270;
  return 0;
}
