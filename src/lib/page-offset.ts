/**
 * Where a page's own area starts, in the container's content coordinates.
 *
 * The rect of a page `.div` is its border box, and pdf.js gives pages a 9px
 * transparent border unless `removePageBorders` is set. Viewport coordinates
 * start inside that border.
 */
export function pageOffsetIn(
  container: HTMLElement,
  pageDiv: HTMLElement,
): { left: number; top: number } {
  const containerRect = container.getBoundingClientRect();
  const pageRect = pageDiv.getBoundingClientRect();
  return {
    left: pageRect.left - containerRect.left + container.scrollLeft + pageDiv.clientLeft,
    top: pageRect.top - containerRect.top + container.scrollTop + pageDiv.clientTop,
  };
}
