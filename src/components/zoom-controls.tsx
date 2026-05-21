import { usePdfContext } from "../context/pdf-context";
import { ZoomInIcon, ZoomOutIcon } from "./icons";

const DEFAULT_PRESETS = [0.5, 1, 1.5, 2] as const;

// Default zoom step. Matches pdf.js's stock 10%-per-tick UX without pulling in
// its internal `DEFAULT_SCALE_DELTA` constant (which is not part of the
// public pdfjs-dist surface).
const ZOOM_STEP_FACTOR = 1.1;
// Clamps mirror pdf.js's own `MIN_SCALE` / `MAX_SCALE` (0.1 / 10) to keep the
// step buttons inside the range the viewer will actually accept.
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 10;

interface ZoomControlsProps {
  /**
   * Discrete zoom presets shown in the dropdown. Defaults to `[0.5, 1, 1.5,
   * 2]` (50% / 100% / 150% / 200%). The dropdown emits `setZoom(preset)`
   * directly — no rounding — so consumers can encode whatever values they
   * care about.
   */
  presets?: readonly number[];
  /** Extra class on the outermost element. */
  className?: string;
}

/**
 * Default zoom UI: `[−] [100%] [+] [preset dropdown]`.
 *
 * The buttons multiply the current scale by `ZOOM_STEP_FACTOR` instead of
 * adding a constant — that matches pdf.js's own zoom UX and avoids
 * "diminishing returns" at high zoom levels. Clamped to `[MIN_ZOOM,
 * MAX_ZOOM]` so the buttons disable at the edges even if pdf.js would
 * accept further values internally.
 *
 * The current-zoom label between the buttons is also a button: clicking it
 * resets to 100% — a convenient affordance that matches both pdf.js's own
 * toolbar and most readers.
 */
export function ZoomControls({ presets = DEFAULT_PRESETS, className }: ZoomControlsProps) {
  const { zoom, setZoom, isLoading } = usePdfContext();

  // Round the display value to an integer percent — fractional pixels in the
  // toolbar look noisy during a zoom transition.
  const percent = Math.round((zoom || 1) * 100);

  // Surface the current zoom on the <select> only if it matches a preset
  // exactly; otherwise the select shows the placeholder. `value=""` is a
  // standard pattern for "no preset matches" so the dropdown stays clearly
  // out of sync with the buttons without lying.
  const presetMatch = presets.find((p) => approximatelyEqual(p, zoom));
  const selectValue = presetMatch !== undefined ? String(presetMatch) : "";

  const decrementDisabled = isLoading || zoom <= MIN_ZOOM + 1e-6;
  const incrementDisabled = isLoading || zoom >= MAX_ZOOM - 1e-6;

  return (
    <div
      className={["pdfv-zoom-controls", className].filter(Boolean).join(" ")}
      data-pdfv-zoom-controls=""
    >
      <button
        type="button"
        className="pdfv-toolbar-button"
        aria-label="Zoom out"
        disabled={decrementDisabled}
        onClick={() => {
          const next = clamp(zoom / ZOOM_STEP_FACTOR, MIN_ZOOM, MAX_ZOOM);
          setZoom(next);
        }}
      >
        <ZoomOutIcon />
      </button>
      <button
        type="button"
        className="pdfv-zoom-controls-current"
        aria-label="Reset zoom to 100%"
        disabled={isLoading}
        onClick={() => setZoom(1)}
      >
        {percent}%
      </button>
      <button
        type="button"
        className="pdfv-toolbar-button"
        aria-label="Zoom in"
        disabled={incrementDisabled}
        onClick={() => {
          const next = clamp(zoom * ZOOM_STEP_FACTOR, MIN_ZOOM, MAX_ZOOM);
          setZoom(next);
        }}
      >
        <ZoomInIcon />
      </button>
      <select
        className="pdfv-zoom-controls-select"
        aria-label="Zoom preset"
        value={selectValue}
        disabled={isLoading}
        onChange={(event) => {
          const value = event.target.value;
          if (value === "") {
            return;
          }
          const parsed = Number(value);
          if (Number.isFinite(parsed) && parsed > 0) {
            setZoom(parsed);
          }
        }}
      >
        <option value="" disabled>
          Preset
        </option>
        {presets.map((preset) => (
          <option key={preset} value={preset}>
            {Math.round(preset * 100)}%
          </option>
        ))}
      </select>
    </div>
  );
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

// Float comparison tolerant of pdf.js's internal scale rounding. Without this
// the preset dropdown would constantly read "no preset matches" because
// pdf.js may persist e.g. `1.0000000000000002` after a multiplication chain.
function approximatelyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-3;
}
