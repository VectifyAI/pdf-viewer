import { describe, expect, it } from "vitest";

import { fitRegionScale, resolveFit } from "../src/lib/fit";

const VIEWPORT = { width: 600, height: 800 };
const FIT = { minSidePx: 48, fill: 0.5, maxScale: 4 };

describe("fit / resolveFit", () => {
  it("is off unless asked for", () => {
    expect(resolveFit(undefined)).toBeNull();
    expect(resolveFit(false)).toBeNull();
  });

  it("fills in the defaults, keeping what is given", () => {
    expect(resolveFit(true)).toEqual(FIT);
    expect(resolveFit({ maxScale: 8 })).toEqual({ ...FIT, maxScale: 8 });
  });
});

describe("fit / fitRegionScale", () => {
  it("zooms a small region until it fills the viewport's share the tighter way", () => {
    // 20 x 10 px: half of 600 wide is 15x, half of 800 high is 40x; 15x wins, then the cap.
    expect(fitRegionScale({ width: 20, height: 10 }, VIEWPORT, 0.25, FIT)).toBeCloseTo(3.75);
    expect(fitRegionScale({ width: 20, height: 10 }, VIEWPORT, 1, FIT)).toBe(4);
  });

  it("leaves a region whose shorter side is already big enough", () => {
    expect(fitRegionScale({ width: 120, height: 48 }, VIEWPORT, 1, FIT)).toBeNull();
  });

  it("leaves a long thin row it could not grow without overflowing", () => {
    expect(fitRegionScale({ width: 580, height: 12 }, VIEWPORT, 1, FIT)).toBeNull();
  });

  it("leaves a region with no area", () => {
    expect(fitRegionScale({ width: 0, height: 10 }, VIEWPORT, 1, FIT)).toBeNull();
  });

  it("never zooms out to reach the cap", () => {
    expect(fitRegionScale({ width: 4, height: 4 }, VIEWPORT, 5, FIT)).toBeNull();
  });
});
