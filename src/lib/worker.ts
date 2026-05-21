import { GlobalWorkerOptions } from "pdfjs-dist";

let configuredSrc: string | undefined;

/**
 * Configure the pdf.js worker script URL. Must be called once before the first
 * `<PdfViewer />` mounts. Subsequent calls with the same `src` are no-ops; calls
 * with a different `src` re-point pdf.js to the new worker.
 *
 * The worker asset itself (`pdf.worker.min.mjs`) is **not** bundled with this
 * package — consumers should copy it from `pdfjs-dist/build/` into their public
 * directory and pass the served URL here.
 */
export function configurePdfWorker(src: string): void {
  if (!src) {
    throw new Error("configurePdfWorker requires a non-empty src string.");
  }
  if (configuredSrc === src) {
    return;
  }
  GlobalWorkerOptions.workerSrc = src;
  configuredSrc = src;
}

/**
 * Internal: reset the cached src so tests can re-run `configurePdfWorker`
 * deterministically. Not part of the public API.
 *
 * @internal
 */
export function _resetPdfWorkerForTests(): void {
  configuredSrc = undefined;
}
