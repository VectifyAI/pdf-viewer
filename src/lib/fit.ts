import type { ScrollToRegionFit } from "../types";

const DEFAULT_MIN_SIDE_PX = 48;
const DEFAULT_FILL = 0.5;
const DEFAULT_MAX_SCALE = 4;

export interface ResolvedFit {
  minSidePx: number;
  fill: number;
  maxScale: number;
}

/** `fit` as passed to `scrollToRegion`, with defaults; `null` when off. */
export function resolveFit(fit: boolean | ScrollToRegionFit | undefined): ResolvedFit | null {
  if (!fit) {
    return null;
  }
  const options = fit === true ? {} : fit;
  return {
    minSidePx: options.minSidePx ?? DEFAULT_MIN_SIDE_PX,
    fill: options.fill ?? DEFAULT_FILL,
    maxScale: options.maxScale ?? DEFAULT_MAX_SCALE,
  };
}

/**
 * The scale to zoom to so a region too small to see fills `fit.fill` of the
 * viewport, each way — or `null` to keep the current scale: the region's
 * shorter side is already `fit.minSidePx` or more, it has no area, or the fit
 * would not zoom in (a long thin row can be small one way and too wide to
 * grow the other). `region` is its on-screen size at `currentScale`.
 */
export function fitRegionScale(
  region: { width: number; height: number },
  container: { width: number; height: number },
  currentScale: number,
  fit: ResolvedFit,
): number | null {
  if (region.width <= 0 || region.height <= 0) {
    return null;
  }
  if (Math.min(region.width, region.height) >= fit.minSidePx) {
    return null;
  }
  const growth = Math.min(
    (container.width * fit.fill) / region.width,
    (container.height * fit.fill) / region.height,
  );
  const scale = Math.min(currentScale * growth, fit.maxScale);
  return scale > currentScale ? scale : null;
}
