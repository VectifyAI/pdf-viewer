import "@testing-library/jest-dom/vitest";

// jsdom does not implement Canvas / Worker / DOMMatrix. pdfjs-dist references
// these at module-evaluation time, so importing the real module would throw
// before any test code runs. The component tests mock pdfjs-dist outright; the
// only test that imports the real module is `worker.test.ts`, which just toggles
// a global string. The minimal stubs below let that import resolve without
// pretending to render anything.

class DOMMatrixStub {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;
  m11 = 1;
  m12 = 0;
  m13 = 0;
  m14 = 0;
  m21 = 0;
  m22 = 1;
  m23 = 0;
  m24 = 0;
  m31 = 0;
  m32 = 0;
  m33 = 1;
  m34 = 0;
  m41 = 0;
  m42 = 0;
  m43 = 0;
  m44 = 1;
  is2D = true;
  isIdentity = true;
}

class Path2DStub {
  addPath(): void {}
  arc(): void {}
  arcTo(): void {}
  bezierCurveTo(): void {}
  closePath(): void {}
  ellipse(): void {}
  lineTo(): void {}
  moveTo(): void {}
  quadraticCurveTo(): void {}
  rect(): void {}
}

class OffscreenCanvasStub {
  width: number;
  height: number;

  constructor(width = 0, height = 0) {
    this.width = width;
    this.height = height;
  }

  getContext(): unknown {
    return null;
  }
}

// `PdfCanvasHost` mounts a `ResizeObserver` against the viewer container so
// pages reflow when the container resizes. jsdom does not ship one, so we
// provide an inert stub — the resize-driven reflow path is exercised only in
// real browsers (Storybook visual tests), not unit tests. Tests that need to
// observe resize callbacks can override `globalThis.ResizeObserver` per-suite.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

// `HighlightOverlay` uses `IntersectionObserver` to drop the overlay when its
// page leaves the pdfjs LRU buffer. jsdom does not ship one, so we provide a
// minimal stub that fires a single "currently intersecting" entry on observe
// and is otherwise inert. Tests that care about the observed behavior can
// override `globalThis.IntersectionObserver` per-suite.
class IntersectionObserverStub {
  private callback: IntersectionObserverCallback;
  root = null;
  rootMargin = "";
  thresholds: ReadonlyArray<number> = [];

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element): void {
    // Synchronously report the target as intersecting. Real browsers schedule
    // the callback in a microtask but firing inline keeps tests deterministic
    // without forcing every assertion to await a tick.
    const entry = {
      isIntersecting: true,
      target,
      intersectionRatio: 1,
      time: 0,
      boundingClientRect: target.getBoundingClientRect?.() ?? ({} as DOMRectReadOnly),
      intersectionRect: {} as DOMRectReadOnly,
      rootBounds: null,
    } satisfies IntersectionObserverEntry;
    this.callback(
      [entry],
      // The real spec passes the observer itself; we don't read it back, but
      // make the shape match for type-correctness.
      this as unknown as IntersectionObserver,
    );
  }

  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

const globals = globalThis as unknown as Record<string, unknown>;
globals.DOMMatrix ??= DOMMatrixStub;
globals.Path2D ??= Path2DStub;
globals.OffscreenCanvas ??= OffscreenCanvasStub;
globals.IntersectionObserver ??= IntersectionObserverStub;
globals.ResizeObserver ??= ResizeObserverStub;
