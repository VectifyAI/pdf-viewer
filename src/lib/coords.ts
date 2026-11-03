import type { BBox } from "../types";
import { isDevEnv } from "./is-dev-env";
import type { PageViewport, PDFPageProxy } from "./pdfjs";

/**
 * Centralized viewport ↔ PDF user-space conversions for highlights.
 * **The only sanctioned home for these transforms — never branch on
 * `viewport.rotation` in component code.** Routes rotation/scale through
 * `viewport.convertToViewportRectangle` / `convertToPdfPoint`.
 *
 * pdf.js page extent: `PDFPageProxy.view = [xMin, yMin, xMax, yMax]` in PDF
 * user space (bottom-left origin, `y` up, units = PDF points).
 */

const MIN_BBOX_COORD = 0;
const MAX_BBOX_COORD = 1000;

function isFiniteNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/**
 * Throws in dev; logs once in prod then still throws so the type assertion
 * stays sound. Rejects inverted boxes (`x0 > x1` or `y0 > y1`) — the type
 * orders coordinates top-left → bottom-right by contract.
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
  console.warn(message);
  throw new TypeError(message);
}

/**
 * Project a bbox to PDF user-space corner points. The output is unrotated /
 * unscaled — the caller applies rotation × scale × flip via `PageViewport`.
 *
 * Mapping: bbox top-left `(x0, y0)` →
 *   `(xMin + x0/1000 * pageWidth, yMax - y0/1000 * pageHeight)`.
 */
function bboxToPdfRect(view: readonly number[], bbox: BBox): [number, number, number, number] {
  const xMin = view[0] ?? 0;
  const yMin = view[1] ?? 0;
  const xMax = view[2] ?? 0;
  const yMax = view[3] ?? 0;
  const pageWidth = xMax - xMin;
  const pageHeight = yMax - yMin;
  const [x0, y0, x1, y1] = bbox;
  const pdfX0 = xMin + (x0 / MAX_BBOX_COORD) * pageWidth;
  const pdfY0 = yMax - (y0 / MAX_BBOX_COORD) * pageHeight;
  const pdfX1 = xMin + (x1 / MAX_BBOX_COORD) * pageWidth;
  const pdfY1 = yMax - (y1 / MAX_BBOX_COORD) * pageHeight;
  return [pdfX0, pdfY0, pdfX1, pdfY1];
}

/**
 * Bbox → viewport-space CSS rect. Both PDF corners pass through
 * `convertToViewportRectangle` (rotation × scale × flip in one shot); the
 * resulting corner order may be swapped, so we normalize via `min`/`max`.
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
 * Bbox → `XYZ` destination tuple for `scrollPageIntoView`. Trailing `null`
 * preserves the current zoom.
 *
 * Vertical anchor is the bbox midpoint: `scrollPageIntoView` places the
 * `(x, y)` at the top of the visible area, so a midpoint anchor produces a
 * natural overshoot that prevents the highlight from clipping the top edge.
 * Zero-area bboxes fall back to `y0` to avoid biasing the anchor.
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
  // Always emit a fresh `{ name: "XYZ" }` — pdf.js mutates the object
  // internally on some paths.
  return [null, { name: "XYZ" }, xPdf, yPdf, null];
}

/**
 * A bbox in the page's **displayed** frame — top-left of the page as it reads
 * after its `/Rotate`, the way a rendered page image shows it — to the
 * unrotated page frame every other transform here takes. A scale-1 viewport
 * already carries the page's rotation, so the displayed bbox is a rect on it.
 */
export function displayedBBoxToPageBBox(page: PDFPageProxy, bbox: BBox): BBox {
  assertBBox(bbox);
  const viewport = page.getViewport({ scale: 1 });
  const [x0, y0, x1, y1] = bbox;
  return viewportRectToBBox(viewport, {
    left: (x0 / MAX_BBOX_COORD) * viewport.width,
    top: (y0 / MAX_BBOX_COORD) * viewport.height,
    width: ((x1 - x0) / MAX_BBOX_COORD) * viewport.width,
    height: ((y1 - y0) / MAX_BBOX_COORD) * viewport.height,
  });
}

/**
 * Inverse of {@link bboxToViewportRect}. Round-trip error is `±1` per
 * coordinate, dominated by the final `Math.round`; output is clamped to
 * `[0, 1000]` so floating-point drift can't produce an out-of-range bbox.
 */
export function viewportRectToBBox(
  viewport: PageViewport,
  rect: { left: number; top: number; width: number; height: number },
): BBox {
  const { left, top, width, height } = rect;
  const right = left + width;
  const bottom = top + height;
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
  // min/max normalizes corner order in case rotation swapped them.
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
