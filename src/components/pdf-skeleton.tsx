import { useDelayedMount } from "../hooks/use-delayed-mount";

const DEFAULT_DELAY_MS = 100;

interface PdfSkeletonProps {
  /**
   * Number of placeholder page rectangles to render. Defaults to `1`. Useful
   * when the consumer wants a multi-page silhouette to roughly match the
   * height of the real document — keeps scroll position from jumping when
   * the PDF takes over.
   */
  count?: number;

  /** Extra class on the outermost container element. */
  className?: string;

  /**
   * Milliseconds to wait before the skeleton becomes visible. Avoids the
   * "100ms grey flash" when the document loads almost instantly. Set to `0`
   * to render the skeleton synchronously on mount (useful for tests and for
   * stories that explicitly want to show the skeleton state).
   */
  delayMs?: number;
}

/**
 * Loading placeholder shown while a PDF document is in flight.
 *
 * Renders `count` A4-portrait (595:842) rectangles with a subtle shimmer
 * animation. Visually anchors the viewport at roughly the right size so the
 * layout does not jump when the real PDF takes over.
 *
 * @remarks
 * - The animation is pure CSS (`@keyframes pdfv-skeleton-shimmer`). We
 *   deliberately avoid JS-driven animation so the skeleton stays cheap to
 *   mount/unmount and does not chew RAF budget while the document is
 *   loading.
 * - {@link useDelayedMount} gates first paint by `delayMs` (default 100ms).
 *   This is the standard guard against "flash of skeleton" — a sub-100ms
 *   load resolves before the skeleton appears, so the user only ever sees
 *   the final PDF.
 * - The skeleton is unstyled past the `.pdfv-skeleton` selector so consumer
 *   CSS can override (`bg-*` tokens, custom shimmer color, etc.) without
 *   `!important`. See `src/styles.css` for the base definition.
 */
export function PdfSkeleton({
  count = 1,
  className,
  delayMs = DEFAULT_DELAY_MS,
}: PdfSkeletonProps) {
  const visible = useDelayedMount(delayMs);

  // Clamp `count` defensively. A consumer passing 0 or a negative value
  // collapses to a single sheet so the host container is still visible — a
  // "loading" state with no DOM looks like the viewer is broken.
  const sheets = Math.max(1, Math.floor(count));

  const containerClassName = ["pdfv-skeleton", className].filter(Boolean).join(" ");

  return (
    <div
      className={containerClassName}
      role="status"
      aria-busy="true"
      aria-label="Loading PDF document"
      data-pdfv-skeleton-visible={visible ? "true" : "false"}
    >
      {visible
        ? Array.from({ length: sheets }, (_, index) => (
            <div
              // Index is the only identity we have for these placeholders —
              // they are interchangeable, and `count` only ever grows or
              // shrinks at the tail.
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder list has no stable identity
              key={index}
              className="pdfv-skeleton-page"
              aria-hidden="true"
            />
          ))
        : null}
    </div>
  );
}
