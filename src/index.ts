import "./styles.css";

export { PageIndicator } from "./components/page-indicator";
export { PdfSkeleton } from "./components/pdf-skeleton";
export { RotationControl } from "./components/rotation-control";
export { Toolbar } from "./components/toolbar";
export { ZoomControls } from "./components/zoom-controls";
export { type PdfContextValue, usePdfContext } from "./context/pdf-context";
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
export type {
  BBox,
  PdfTextBlock,
  PdfViewerHandle,
  PdfViewerProps,
  ScrollToRegionOptions,
} from "./types";
