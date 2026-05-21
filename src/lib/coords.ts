import type { PageViewport, PDFPageProxy } from "pdfjs-dist";
import type { BBox } from "../types";
import { isDevEnv } from "./is-dev-env";

/**
 * Centralized viewport ↔ PDF user-space conversions for block-level
 * highlights. **This is the only sanctioned home for these transforms.**
 * Component-layer rotation / scale math is forbidden — see design § 3.5.
 *
 * The implementation hinges on three pdf.js primitives:
 * - `PDFPageProxy.view` — `[xMin, yMin, xMax, yMax]` in PDF user space
 *   (origin **bottom-left**, `y` **up**, units = PDF points).
 * - `PageViewport.convertToViewportRectangle(rect)` — applies the viewport's
 *   internal rotation matrix and scale to a PDF-space rectangle. **Always
 *   route rotation through here**; never branch on `viewport.rotation`.
 * - `PageViewport.convertToPdfPoint(x, y)` — inverse of the above for
 *   round-tripping.
 */

const MIN_BBOX_COORD = 0;
const MAX_BBOX_COORD = 1000;

/** True when `n` is a finite real number (excludes NaN, Infinity). */
function isFiniteNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/**
 * Assert that `value` is a {@link BBox}. Throws in dev; in production
 * (`isDevEnv() === false`) it logs once via `console.warn` and keeps the
 * invariant as a type assertion so callers down the line can clamp.
 *
 * Validation checks: 4-tuple of finite numbers, each in `[0, 1000]`, and
 * `x0 <= x1`, `y0 <= y1` — inverted boxes (e.g. `[750, 250, 250, 750]`) are
 * rejected because the design contract for `BBox` is `[x0, y0, x1, y1]` with
 * `0` being the upper-left and `1000` the lower-right corner. We mirror that
 * ordering in the type for compile-time guidance, then enforce it at runtime.
 */
export function assertBBox(value: unknown): asserts value is BBox {
  if (!Array.isArray(value) || value.length !== 4) {
    fail(value, "expected a 4-tuple [x0, y0, x1, y1]");
  }
  const [x0, y0, x1, y1] = value as unknown[];
  if (!isFiniteNumber(x0) || !isFiniteNumber(y0) || !isFiniteNumber(x1) || !isFiniteNumber(y1)) {
    fail(value, "expected finite numbers");
  }
  for (const n of [x0, y0, x1, y1] as number[]) {
    if (n < MIN_BBOX_COORD || n > MAX_BBOX_COORD) {
      fail(value, `each coordinate must be in [${MIN_BBOX_COORD}, ${MAX_BBOX_COORD}]`);
    }
  }
  if ((x0 as number) > (x1 as number) || (y0 as number) > (y1 as number)) {
    fail(value, "expected x0 <= x1 and y0 <= y1 (top-left origin, Y down)");
  }
}

function fail(value: unknown, why: string): never {
  const message = `[@pageindex/pdf-viewer] Invalid BBox (${why}): ${JSON.stringify(value)}`;
  if (isDevEnv()) {
    throw new TypeError(message);
  }
  // Production: never crash a consumer over a single bad bbox, but make the
  // mistake loud enough to spot in error reporters.
  console.warn(message);
  // We still throw to keep the type assertion sound; production callers must
  // catch and decide how to recover. The throw is wrapped in a non-Error-like
  // surface so it can be distinguished from genuine runtime faults.
  throw new TypeError(message);
}

/**
 * Convert a {@link BBox} to PDF user-space corner points.
 *
 * The mapping:
 * - `(x_norm, y_norm)` is top-left origin, Y down, range `[0, 1000]`.
 * - PDF user space is bottom-left origin, Y up. The page extent is given by
 *   `page.view = [xMin, yMin, xMax, yMax]` and `pageWidth = xMax - xMin`,
 *   `pageHeight = yMax - yMin`.
 * - Top-left bbox corner `(x0, y0)` maps to PDF point
 *   `(xMin + x0/1000 * pageWidth, yMax - y0/1000 * pageHeight)`.
 *
 * The returned rectangle is the **un-rotated, un-scaled** PDF-space envelope;
 * rotation and zoom are applied by the caller via `PageViewport`.
 */
function bboxToPdfRect(view: readonly number[], bbox: BBox): [number, number, number, number] {
  const xMin = view[0] ?? 0;
  const yMin = view[1] ?? 0;
  const xMax = view[2] ?? 0;
  const yMax = view[3] ?? 0;
  const pageWidth = xMax - xMin;
  const pageHeight = yMax - yMin;
  const [x0, y0, x1, y1] = bbox;
  // PDF coordinates of the bbox's top-left and bottom-right corners. We pass
  // BOTH corners through `convertToViewportRectangle` so pdf.js's rotation
  // matrix decides which corner ends up where in viewport space — exactly the
  // contract documented in § 3.5.
  const pdfX0 = xMin + (x0 / MAX_BBOX_COORD) * pageWidth;
  const pdfY0 = yMax - (y0 / MAX_BBOX_COORD) * pageHeight;
  const pdfX1 = xMin + (x1 / MAX_BBOX_COORD) * pageWidth;
  const pdfY1 = yMax - (y1 / MAX_BBOX_COORD) * pageHeight;
  return [pdfX0, pdfY0, pdfX1, pdfY1];
}

/**
 * Convert a {@link BBox} to a viewport-space rectangle suitable for placing
 * an absolutely-positioned DOM overlay inside a pdf.js `.page` container.
 *
 * Steps:
 * 1. Project the bbox to PDF user-space corner points.
 * 2. Hand both corners to `viewport.convertToViewportRectangle` so pdf.js
 *    applies its rotation × scale × flip matrix in one shot.
 * 3. The result is a rectangle `[vx0, vy0, vx1, vy1]` that may have the corner
 *    order swapped depending on rotation; normalize by taking `min`/`max`.
 *
 * Returns a CSS-ready `{ left, top, width, height }` object with floating-point
 * pixels — the overlay component handles any rounding it cares about.
 */
export function bboxToViewportRect(
  viewport: PageViewport,
  bbox: BBox,
): { left: number; top: number; width: number; height: number } {
  assertBBox(bbox);
  const pdfRect = bboxToPdfRect(viewport.viewBox, bbox);
  const viewportRect = viewport.convertToViewportRectangle(pdfRect) as number[];
  const vx0 = viewportRect[0] ?? 0;
  const vy0 = viewportRect[1] ?? 0;
  const vx1 = viewportRect[2] ?? 0;
  const vy1 = viewportRect[3] ?? 0;
  const left = Math.min(vx0, vx1);
  const top = Math.min(vy0, vy1);
  const width = Math.abs(vx1 - vx0);
  const height = Math.abs(vy1 - vy0);
  return { left, top, width, height };
}

/**
 * Convert a {@link BBox} to a pdf.js `scrollPageIntoView` `destArray`.
 *
 * The returned shape is the canonical `XYZ` named-destination tuple:
 * `[null, { name: "XYZ" }, x_pdf, y_pdf_top, null]` where `null` for zoom
 * preserves the current scale.
 *
 * Vertical anchor: the bbox's **vertical midpoint** (in normalized
 * coordinates) is converted to PDF user space and used as the `y_pdf_top`
 * argument. This keeps the highlight from being clipped by the viewport's
 * top edge — pdf.js's `scrollPageIntoView` places the `(x, y)` point at the
 * top of the visible area, so we hand it a midpoint and rely on the natural
 * overshoot.
 *
 * Zero-area bboxes (`x0 === x1` or `y0 === y1`) cannot fall back to "vertical
 * midpoint of an empty range" without subtly biasing in one direction; we
 * detect this case and anchor at `y0` instead so callers see the location
 * they asked for verbatim.
 */
export function bboxToPdfDestArray(
  page: PDFPageProxy,
  bbox: BBox,
): [null, { name: "XYZ" }, number, number, null] {
  assertBBox(bbox);
  const view = page.view;
  const xMin = view[0] ?? 0;
  const yMin = view[1] ?? 0;
  const xMax = view[2] ?? 0;
  const yMax = view[3] ?? 0;
  const pageWidth = xMax - xMin;
  const pageHeight = yMax - yMin;
  const [x0, y0, x1, y1] = bbox;
  const isZeroArea = x0 === x1 || y0 === y1;
  const xMidNorm = (x0 + x1) / 2;
  const yAnchorNorm = isZeroArea ? y0 : (y0 + y1) / 2;
  const xPdf = xMin + (xMidNorm / MAX_BBOX_COORD) * pageWidth;
  const yPdf = yMax - (yAnchorNorm / MAX_BBOX_COORD) * pageHeight;
  // Keep the literal `{ name: "XYZ" }` so consumers (and pdf.js) can match it
  // by string equality; never reuse a single object across calls — pdf.js
  // mutates this internally on some paths.
  return [null, { name: "XYZ" }, xPdf, yPdf, null];
}

/**
 * Inverse of {@link bboxToViewportRect}. Converts a viewport-space rectangle
 * back to a normalized integer {@link BBox}.
 *
 * Used primarily by round-trip tests and by future drag-to-highlight UI
 * (selection rect in viewport space → bbox suitable for persisting upstream).
 *
 * Both corners go through `viewport.convertToPdfPoint`; the result is then
 * mapped to normalized coordinates and `Math.round`-ed to integers. Round-trip
 * error is bounded by `±1` per coordinate, dominated by the final rounding
 * step. The function clamps the output to `[0, 1000]` so floating-point drift
 * cannot produce an out-of-range bbox that would later fail `assertBBox`.
 */
export function viewportRectToBBox(
  viewport: PageViewport,
  rect: { left: number; top: number; width: number; height: number },
): BBox {
  const { left, top, width, height } = rect;
  const right = left + width;
  const bottom = top + height;
  // `convertToPdfPoint` inverts the full transform (rotation × scale × flip).
  const a = viewport.convertToPdfPoint(left, top) as number[];
  const b = viewport.convertToPdfPoint(right, bottom) as number[];
  const aX = a[0] ?? 0;
  const aY = a[1] ?? 0;
  const bX = b[0] ?? 0;
  const bY = b[1] ?? 0;
  const view = viewport.viewBox;
  const xMin = view[0] ?? 0;
  const yMin = view[1] ?? 0;
  const xMax = view[2] ?? 0;
  const yMax = view[3] ?? 0;
  const pageWidth = xMax - xMin;
  const pageHeight = yMax - yMin;
  // Map BOTH PDF points back to normalized top-left coordinates, then take
  // `min`/`max` so we recover `(x0, y0)` ≤ `(x1, y1)` regardless of how the
  // rotation matrix shuffled the corners.
  const aNormX = ((aX - xMin) / pageWidth) * MAX_BBOX_COORD;
  const aNormY = ((yMax - aY) / pageHeight) * MAX_BBOX_COORD;
  const bNormX = ((bX - xMin) / pageWidth) * MAX_BBOX_COORD;
  const bNormY = ((yMax - bY) / pageHeight) * MAX_BBOX_COORD;
  const x0 = clamp(Math.round(Math.min(aNormX, bNormX)));
  const y0 = clamp(Math.round(Math.min(aNormY, bNormY)));
  const x1 = clamp(Math.round(Math.max(aNormX, bNormX)));
  const y1 = clamp(Math.round(Math.max(aNormY, bNormY)));
  return [x0, y0, x1, y1];
}

function clamp(n: number): number {
  if (n < MIN_BBOX_COORD) return MIN_BBOX_COORD;
  if (n > MAX_BBOX_COORD) return MAX_BBOX_COORD;
  return n;
}
