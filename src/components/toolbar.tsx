import type { ReactNode } from "react";

import { PageIndicator } from "./page-indicator";
import { RotationControl } from "./rotation-control";
import { ZoomControls } from "./zoom-controls";

interface ToolbarProps {
  /**
   * Vertical placement relative to the viewer container. The toolbar is a
   * sibling of `.pdfv-container` and renders at the top or bottom of its
   * parent (typically a flex column). Border styles in
   * `src/styles.css` follow the `data-position` attribute so consumers can
   * style top vs. bottom independently without re-implementing the
   * subcomponents.
   *
   * Default: `"bottom"`.
   */
  position?: "top" | "bottom";
  /** Extra class on the outermost element. */
  className?: string;
  /**
   * Override the default subcomponent layout. When provided, the toolbar
   * renders these children verbatim (still wrapped in the `.pdfv-toolbar`
   * shell). When omitted, the default `[PageIndicator] | [ZoomControls] |
   * [RotationControl]` layout is used.
   *
   * Children themselves still read from `usePdfContext()`, so consumers can
   * mix-and-match the subcomponents or interleave their own.
   */
  children?: ReactNode;
}

/**
 * Default toolbar: a horizontal row containing the page indicator, zoom
 * controls, and rotation control with a thin vertical divider between
 * each group.
 *
 * The toolbar itself owns no state — every subcomponent talks to
 * `usePdfContext()` directly. That keeps the layout swappable: consumers can
 * write their own toolbar by composing `<ZoomControls />` /
 * `<PageIndicator />` / `<RotationControl />` in any arrangement, or by
 * passing custom children to this component to keep the shell but change the
 * inner layout.
 */
export function Toolbar({ position = "bottom", className, children }: ToolbarProps) {
  const containerClassName = ["pdfv-toolbar", className].filter(Boolean).join(" ");

  return (
    <div className={containerClassName} data-position={position} role="toolbar">
      {children !== undefined ? (
        children
      ) : (
        <>
          <PageIndicator />
          <span className="pdfv-toolbar-divider" aria-hidden="true" />
          <ZoomControls />
          <span className="pdfv-toolbar-divider" aria-hidden="true" />
          <RotationControl />
        </>
      )}
    </div>
  );
}
