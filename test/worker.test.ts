import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalWorkerOptions } from "../src/lib/pdfjs";

import { _resetPdfWorkerForTests, configurePdfWorker } from "../src/lib/worker";

describe("configurePdfWorker", () => {
  afterEach(() => {
    _resetPdfWorkerForTests();
    GlobalWorkerOptions.workerSrc = "";
    vi.restoreAllMocks();
  });

  it("sets pdfjs.GlobalWorkerOptions.workerSrc", () => {
    configurePdfWorker("/pdfjs/pdf.worker.min.mjs");
    expect(GlobalWorkerOptions.workerSrc).toBe("/pdfjs/pdf.worker.min.mjs");
  });

  it("is idempotent when called with the same src", () => {
    configurePdfWorker("/static/pdf.worker.min.mjs");
    // Mutate the global underneath us to detect whether the second call rewrites it.
    GlobalWorkerOptions.workerSrc = "/changed/by-someone-else.mjs";
    configurePdfWorker("/static/pdf.worker.min.mjs");
    expect(GlobalWorkerOptions.workerSrc).toBe("/changed/by-someone-else.mjs");
  });

  it("updates the workerSrc when called with a different src", () => {
    configurePdfWorker("/a.mjs");
    configurePdfWorker("/b.mjs");
    expect(GlobalWorkerOptions.workerSrc).toBe("/b.mjs");
  });

  it("throws when given an empty src", () => {
    expect(() => configurePdfWorker("")).toThrow(/non-empty/);
  });
});
