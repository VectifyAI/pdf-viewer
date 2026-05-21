import "./styles.css";

export { PdfSkeleton } from "./components/pdf-skeleton";
export {
  classifyPdfError,
  PdfCorsError,
  PdfDecodeError,
  PdfDownloadError,
} from "./lib/errors";
export {
  checkPdfjsVersion,
  EXPECTED_PDFJS_VERSION_MAJOR,
  EXPECTED_PDFJS_VERSION_MIN_MINOR,
} from "./lib/version";
export { configurePdfWorker } from "./lib/worker";
export { PdfViewer } from "./pdf-viewer";
export type { BBox, PdfTextBlock, PdfViewerHandle, PdfViewerProps } from "./types";
