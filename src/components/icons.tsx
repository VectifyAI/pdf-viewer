/**
 * Inline SVG icons used by the default toolbar subcomponents.
 *
 * Inlined (vs. a `lucide-react` dependency) for three reasons:
 * 1. Avoids the design-doc "no hard dep on `lucide-react`" constraint.
 * 2. The total icon surface is tiny (5 glyphs) — a runtime dep would dwarf
 *    the actual SVG payload.
 * 3. Consumers swapping the toolbar for a custom one can read the SVG out of
 *    these primitives directly without yet another peer dep.
 *
 * All icons share a uniform 16×16 viewBox and inherit `currentColor` so the
 * consumer's CSS (`color: …`) controls hue. `aria-hidden` because the icons
 * sit next to text labels or inside buttons with `aria-label`.
 */
const ICON_SIZE = 16;

interface IconProps {
  className?: string;
}

const COMMON_PROPS = {
  width: ICON_SIZE,
  height: ICON_SIZE,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/** `+` sign for the zoom-in button. */
export function ZoomInIcon({ className }: IconProps) {
  return (
    <svg {...COMMON_PROPS} className={className}>
      <title>Zoom in</title>
      <line x1="8" y1="3" x2="8" y2="13" />
      <line x1="3" y1="8" x2="13" y2="8" />
    </svg>
  );
}

/** `−` sign for the zoom-out button. */
export function ZoomOutIcon({ className }: IconProps) {
  return (
    <svg {...COMMON_PROPS} className={className}>
      <title>Zoom out</title>
      <line x1="3" y1="8" x2="13" y2="8" />
    </svg>
  );
}

/** Curved arrow for the rotate-90 button. */
export function RotateIcon({ className }: IconProps) {
  return (
    <svg {...COMMON_PROPS} className={className}>
      <title>Rotate</title>
      <path d="M3 8a5 5 0 1 0 1.5-3.54" />
      <polyline points="3,3 3,5 5,5" />
    </svg>
  );
}

/** Caret/chevron pointing left, used for "previous page". */
export function ChevronLeftIcon({ className }: IconProps) {
  return (
    <svg {...COMMON_PROPS} className={className}>
      <title>Previous</title>
      <polyline points="10,3 5,8 10,13" />
    </svg>
  );
}

/** Caret/chevron pointing right, used for "next page". */
export function ChevronRightIcon({ className }: IconProps) {
  return (
    <svg {...COMMON_PROPS} className={className}>
      <title>Next</title>
      <polyline points="6,3 11,8 6,13" />
    </svg>
  );
}
