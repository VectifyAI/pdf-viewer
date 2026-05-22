import { GlobalWorkerOptions } from "pdfjs-dist";

let configuredSrc: string | undefined;

/**
 * Configure the pdf.js worker URL. Call once before the first `<PdfViewer />`
 * mounts. Idempotent for the same `src`; reassigns on a different `src`.
 *
 * The worker asset (`pdf.worker.min.mjs`) is NOT bundled — consumers copy it
 * from `pdfjs-dist/build/` to their public directory and pass the served URL.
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

/** @internal Reset the cached src for tests. */
export function _resetPdfWorkerForTests(): void {
  configuredSrc = undefined;
}
