import type { PageViewport, PDFPageProxy } from "pdfjs-dist";
import { describe, expect, it } from "vitest";

import {
  assertBBox,
  bboxToPdfDestArray,
  bboxToViewportRect,
  displayedBBoxToPageBBox,
  viewportRectToBBox,
} from "../src/lib/coords";
import type { BBox } from "../src/types";

// ---------------------------------------------------------------------------
// Test viewport
// ---------------------------------------------------------------------------
//
// pdfjs-dist exports `PageViewport` only as a TypeScript type — there is no
// runtime class import, so we reproduce its transform algebra here. The
// implementation below is a verbatim port of pdfjs-dist 5.x's
// `PageViewport` constructor + `convertToViewportRectangle` /
// `convertToPdfPoint` (see `node_modules/pdfjs-dist/build/pdf.mjs`, lines
// 1217-1332). Keeping the math local lets us assert against a closed-form
// expectation without booting pdf.js.

interface MakeViewportOptions {
  viewBox: [number, number, number, number];
  scale: number;
  rotation: 0 | 90 | 180 | 270;
}

function makeViewport({ viewBox, scale, rotation }: MakeViewportOptions): PageViewport {
  const userUnit = 1; // standard PDFs report 1.0 unless explicitly overridden
  const effectiveScale = scale * userUnit;
  const centerX = (viewBox[2] + viewBox[0]) / 2;
  const centerY = (viewBox[3] + viewBox[1]) / 2;
  let rotateA = 1;
  let rotateB = 0;
  let rotateC = 0;
  let rotateD = -1;
  switch (rotation) {
    case 0:
      rotateA = 1;
      rotateB = 0;
      rotateC = 0;
      rotateD = -1;
      break;
    case 90:
      rotateA = 0;
      rotateB = 1;
      rotateC = 1;
      rotateD = 0;
      break;
    case 180:
      rotateA = -1;
      rotateB = 0;
      rotateC = 0;
      rotateD = 1;
      break;
    case 270:
      rotateA = 0;
      rotateB = -1;
      rotateC = -1;
      rotateD = 0;
      break;
  }
  let offsetCanvasX: number;
  let offsetCanvasY: number;
  let width: number;
  let height: number;
  if (rotateA === 0) {
    offsetCanvasX = Math.abs(centerY - viewBox[1]) * effectiveScale;
    offsetCanvasY = Math.abs(centerX - viewBox[0]) * effectiveScale;
    width = (viewBox[3] - viewBox[1]) * effectiveScale;
    height = (viewBox[2] - viewBox[0]) * effectiveScale;
  } else {
    offsetCanvasX = Math.abs(centerX - viewBox[0]) * effectiveScale;
    offsetCanvasY = Math.abs(centerY - viewBox[1]) * effectiveScale;
    width = (viewBox[2] - viewBox[0]) * effectiveScale;
    height = (viewBox[3] - viewBox[1]) * effectiveScale;
  }
  const transform: [number, number, number, number, number, number] = [
    rotateA * effectiveScale,
    rotateB * effectiveScale,
    rotateC * effectiveScale,
    rotateD * effectiveScale,
    offsetCanvasX - rotateA * effectiveScale * centerX - rotateC * effectiveScale * centerY,
    offsetCanvasY - rotateB * effectiveScale * centerX - rotateD * effectiveScale * centerY,
  ];

  const applyTransform = (x: number, y: number): [number, number] => [
    x * transform[0] + y * transform[2] + transform[4],
    x * transform[1] + y * transform[3] + transform[5],
  ];
  const applyInverseTransform = (x: number, y: number): [number, number] => {
    const d = transform[0] * transform[3] - transform[1] * transform[2];
    return [
      (x * transform[3] -
        y * transform[2] +
        transform[2] * transform[5] -
        transform[4] * transform[3]) /
        d,
      (-x * transform[1] +
        y * transform[0] +
        transform[4] * transform[1] -
        transform[5] * transform[0]) /
        d,
    ];
  };

  return {
    viewBox,
    userUnit,
    scale,
    rotation,
    offsetX: 0,
    offsetY: 0,
    width,
    height,
    transform,
    convertToViewportPoint(x: number, y: number) {
      return applyTransform(x, y);
    },
    convertToViewportRectangle(rect: number[]) {
      const tl = applyTransform(rect[0] ?? 0, rect[1] ?? 0);
      const br = applyTransform(rect[2] ?? 0, rect[3] ?? 0);
      return [tl[0], tl[1], br[0], br[1]];
    },
    convertToPdfPoint(x: number, y: number) {
      return applyInverseTransform(x, y);
    },
    // `clone` / `rawDims` are unused by the SUT; cast through to satisfy the
    // type while keeping the fake intentionally minimal.
  } as unknown as PageViewport;
}

function makePage(viewBox: [number, number, number, number]): PDFPageProxy {
  return { view: viewBox } as unknown as PDFPageProxy;
}

// ---------------------------------------------------------------------------
// Page sizes from § 3.5 test matrix
// ---------------------------------------------------------------------------

const PAGE_SIZES = {
  "A4 portrait": [0, 0, 595, 842] as [number, number, number, number],
  "A4 landscape": [0, 0, 842, 595] as [number, number, number, number],
  Letter: [0, 0, 612, 792] as [number, number, number, number],
} as const;

const ROTATIONS = [0, 90, 180, 270] as const;
const SCALES = [0.5, 1.0, 2.0] as const;
const BBOXES: ReadonlyArray<{ name: string; bbox: BBox }> = [
  { name: "[0,0,1000,1000] full page", bbox: [0, 0, 1000, 1000] },
  { name: "[100,200,300,400] generic", bbox: [100, 200, 300, 400] },
  { name: "[500,500,500,500] zero area", bbox: [500, 500, 500, 500] },
];

describe("coords / assertBBox", () => {
  it("accepts a well-formed bbox", () => {
    expect(() => assertBBox([0, 0, 1000, 1000])).not.toThrow();
    expect(() => assertBBox([100, 200, 300, 400])).not.toThrow();
    expect(() => assertBBox([500, 500, 500, 500])).not.toThrow();
  });

  it("rejects non-arrays and wrong-length tuples", () => {
    expect(() => assertBBox(null)).toThrow();
    expect(() => assertBBox("nope")).toThrow();
    expect(() => assertBBox([0, 0, 1000])).toThrow();
    expect(() => assertBBox([0, 0, 1000, 1000, 1])).toThrow();
  });

  it("rejects non-finite numbers", () => {
    expect(() => assertBBox([NaN, 0, 1, 1])).toThrow();
    expect(() => assertBBox([0, Infinity, 1, 1])).toThrow();
  });

  it("rejects out-of-range coordinates", () => {
    expect(() => assertBBox([-1, 0, 1000, 1000])).toThrow();
    expect(() => assertBBox([0, 0, 1001, 1000])).toThrow();
  });

  it("rejects inverted (x1<x0 or y1<y0) bboxes", () => {
    // Inverted bboxes are guarded explicitly because the contract is that
    // `[x0,y0]` is upper-left, `[x1,y1]` lower-right. Callers must normalize
    // before passing in — silently swapping would hide upstream bugs.
    expect(() => assertBBox([250, 750, 750, 250])).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Full matrix: rotation × scale × page size × bbox
//
// For each combination we assert three invariants:
// 1. `bboxToViewportRect` matches the hand-computed expected geometry within
//    0.5px (`pdfjs` math is float64 — we want exact agreement modulo the
//    `Math.min`/`Math.max` normalization, which can introduce at most 1 ULP
//    on adversarial inputs).
// 2. `bboxToPdfDestArray` returns the bbox's vertical midpoint in PDF user
//    space (or the y0 fallback for zero-area boxes).
// 3. `viewportRectToBBox(bboxToViewportRect(b))` round-trips to within ±1 of
//    `b` — the integer rounding step is the only source of error.
// ---------------------------------------------------------------------------

describe("coords / matrix", () => {
  for (const [pageName, viewBox] of Object.entries(PAGE_SIZES)) {
    const pageWidth = viewBox[2] - viewBox[0];
    const pageHeight = viewBox[3] - viewBox[1];

    for (const rotation of ROTATIONS) {
      for (const scale of SCALES) {
        const viewport = makeViewport({ viewBox, scale, rotation });
        const page = makePage(viewBox);

        for (const { name: bboxName, bbox } of BBOXES) {
          const matrixLabel = `${pageName} rotation=${rotation} scale=${scale} bbox=${bboxName}`;
          const [x0n, y0n, x1n, y1n] = bbox;

          it(`bboxToViewportRect — ${matrixLabel}`, () => {
            // Hand-rolled expectation: project the bbox into PDF user space,
            // pipe both corners through the viewport's transform, then
            // normalize via min/max. This is exactly what the implementation
            // does — by mirroring it in the test we lock the contract, not
            // the implementation detail (different transform paths must
            // converge to the same axis-aligned rect).
            const pdfX0 = viewBox[0] + (x0n / 1000) * pageWidth;
            const pdfY0 = viewBox[3] - (y0n / 1000) * pageHeight;
            const pdfX1 = viewBox[0] + (x1n / 1000) * pageWidth;
            const pdfY1 = viewBox[3] - (y1n / 1000) * pageHeight;
            const tl = viewport.convertToViewportPoint(pdfX0, pdfY0);
            const br = viewport.convertToViewportPoint(pdfX1, pdfY1);
            const expectedLeft = Math.min(tl[0] as number, br[0] as number);
            const expectedTop = Math.min(tl[1] as number, br[1] as number);
            const expectedWidth = Math.abs((br[0] as number) - (tl[0] as number));
            const expectedHeight = Math.abs((br[1] as number) - (tl[1] as number));

            const actual = bboxToViewportRect(viewport, bbox);
            expect(actual.left).toBeCloseTo(expectedLeft, 1); // 0.5px tolerance
            expect(actual.top).toBeCloseTo(expectedTop, 1);
            expect(actual.width).toBeCloseTo(expectedWidth, 1);
            expect(actual.height).toBeCloseTo(expectedHeight, 1);

            // The rect must lie entirely within the viewport for in-page
            // bboxes (the matrix's three boxes are all in [0,1000]² so this
            // holds at every scale and rotation).
            expect(actual.left).toBeGreaterThanOrEqual(-1e-6);
            expect(actual.top).toBeGreaterThanOrEqual(-1e-6);
            expect(actual.left + actual.width).toBeLessThanOrEqual(viewport.width + 1e-6);
            expect(actual.top + actual.height).toBeLessThanOrEqual(viewport.height + 1e-6);
          });

          it(`bboxToPdfDestArray — ${matrixLabel}`, () => {
            const dest = bboxToPdfDestArray(page, bbox);
            expect(dest[0]).toBeNull();
            expect(dest[1]).toEqual({ name: "XYZ" });
            expect(dest[4]).toBeNull();
            const xPdf = dest[2];
            const yPdf = dest[3];

            const isZeroArea = x0n === x1n || y0n === y1n;
            const expectedXNorm = (x0n + x1n) / 2;
            const expectedYNorm = isZeroArea ? y0n : (y0n + y1n) / 2;
            const expectedXPdf = viewBox[0] + (expectedXNorm / 1000) * pageWidth;
            const expectedYPdf = viewBox[3] - (expectedYNorm / 1000) * pageHeight;
            expect(xPdf).toBeCloseTo(expectedXPdf, 6);
            expect(yPdf).toBeCloseTo(expectedYPdf, 6);
          });

          it(`viewportRectToBBox round-trips — ${matrixLabel}`, () => {
            const rect = bboxToViewportRect(viewport, bbox);
            const recovered = viewportRectToBBox(viewport, rect);
            // Integer rounding is the dominant source of error; the contract
            // tolerates ±1 per coordinate. Zero-area bboxes round-trip
            // exactly because both PDF corners coincide on the relevant
            // axis.
            for (let i = 0; i < 4; i += 1) {
              const recoveredI = recovered[i] ?? 0;
              const bboxI = bbox[i] ?? 0;
              expect(Math.abs(recoveredI - bboxI)).toBeLessThanOrEqual(1);
            }
          });
        }
      }
    }
  }
});

// ---------------------------------------------------------------------------
// Inverted-bbox round-trip
//
// `[250,750,750,250]` is rejected by `assertBBox`, so it can't be passed
// directly. But the SUT must still treat an inverted "reasonable" bbox
// — produced by the inverse function on a viewport rect — as recoverable:
// `viewportRectToBBox` always normalizes via min/max, so any input rect
// produces a well-formed bbox.
// ---------------------------------------------------------------------------

describe("coords / viewportRectToBBox always returns ordered output", () => {
  it("min/max sorts corners produced from a rotation that swaps axes", () => {
    const viewport = makeViewport({
      viewBox: [0, 0, 595, 842],
      scale: 1,
      rotation: 90,
    });
    // The rect itself comes from a forward conversion of an in-range bbox;
    // the inverse must come back ordered (x0<=x1, y0<=y1) even when the
    // 90° rotation "wraps" the corners.
    const original: BBox = [100, 200, 400, 700];
    const rect = bboxToViewportRect(viewport, original);
    const recovered = viewportRectToBBox(viewport, rect);
    const x0 = recovered[0] ?? 0;
    const y0 = recovered[1] ?? 0;
    const x1 = recovered[2] ?? 0;
    const y1 = recovered[3] ?? 0;
    expect(x0).toBeLessThanOrEqual(x1);
    expect(y0).toBeLessThanOrEqual(y1);
  });
});

// ---------------------------------------------------------------------------
// Coverage cleanup
// ---------------------------------------------------------------------------

describe("coords / edge cases not covered by the matrix loop", () => {
  it("bboxToPdfDestArray uses y0 (not the midpoint) for zero-height bboxes", () => {
    const page = makePage([0, 0, 595, 842]);
    // Width is non-zero, height is zero → the y midpoint formula would be
    // numerically equal to y0 already, but we exercise the "isZeroArea"
    // branch explicitly to ensure the chosen anchor is `y0` and not some
    // averaged variant.
    const dest = bboxToPdfDestArray(page, [100, 300, 400, 300]);
    const expectedYPdf = 842 - (300 / 1000) * 842;
    expect(dest[3]).toBeCloseTo(expectedYPdf, 6);
  });

  it("bboxToPdfDestArray treats zero-width as zero-area too", () => {
    const page = makePage([0, 0, 595, 842]);
    const dest = bboxToPdfDestArray(page, [300, 200, 300, 700]);
    // For zero-width the anchor is still y0, not the y-midpoint — both
    // dimensions follow the same rule so the behavior is symmetric.
    const expectedYPdf = 842 - (200 / 1000) * 842;
    expect(dest[3]).toBeCloseTo(expectedYPdf, 6);
  });

  it("bboxToViewportRect zero-area bbox produces a zero-size rect", () => {
    const viewport = makeViewport({ viewBox: [0, 0, 595, 842], scale: 1, rotation: 0 });
    const r = bboxToViewportRect(viewport, [500, 500, 500, 500]);
    expect(r.width).toBeCloseTo(0, 6);
    expect(r.height).toBeCloseTo(0, 6);
  });

  it("clamps round-trip drift back into [0, 1000]", () => {
    // Hand-craft a rect that, after the inverse transform, falls a tiny
    // bit outside [0, 1000] due to floating-point drift; the SUT must clamp
    // rather than emit out-of-range coordinates that would later fail
    // assertBBox.
    const viewport = makeViewport({ viewBox: [0, 0, 595, 842], scale: 1, rotation: 0 });
    const slightlyTooBig = bboxToViewportRect(viewport, [0, 0, 1000, 1000]);
    slightlyTooBig.left -= 0.0001;
    slightlyTooBig.top -= 0.0001;
    slightlyTooBig.width += 0.0002;
    slightlyTooBig.height += 0.0002;
    const recovered = viewportRectToBBox(viewport, slightlyTooBig);
    expect(recovered[0]).toBeGreaterThanOrEqual(0);
    expect(recovered[1]).toBeGreaterThanOrEqual(0);
    expect(recovered[2]).toBeLessThanOrEqual(1000);
    expect(recovered[3]).toBeLessThanOrEqual(1000);
  });
});

describe("coords / displayedBBoxToPageBBox", () => {
  // Closed form for a page turned clockwise by /Rotate: a displayed point
  // (x, y) sits at page point (u, v) = rot0 (x, y), rot90 (y, 1-x),
  // rot180 (1-x, 1-y), rot270 (1-y, x), in 0..1000 units.
  const displayed: BBox = [100, 200, 300, 450];
  const expected: Record<(typeof ROTATIONS)[number], BBox> = {
    0: [100, 200, 300, 450],
    90: [200, 700, 450, 900],
    180: [700, 550, 900, 800],
    270: [550, 100, 800, 300],
  };

  for (const [pageLabel, viewBox] of Object.entries(PAGE_SIZES)) {
    for (const rotation of ROTATIONS) {
      it(`maps the displayed frame to the page frame — ${pageLabel}, rotation ${rotation}`, () => {
        const page = {
          view: viewBox,
          getViewport: ({ scale }: { scale: number }) => makeViewport({ viewBox, scale, rotation }),
        } as unknown as PDFPageProxy;

        expect(displayedBBoxToPageBBox(page, displayed)).toEqual(expected[rotation]);
      });
    }
  }

  it("rejects a malformed bbox before touching the page", () => {
    const page = {} as PDFPageProxy;
    expect(() => displayedBBoxToPageBBox(page, [300, 0, 100, 10] as BBox)).toThrow(TypeError);
  });
});
