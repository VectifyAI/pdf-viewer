import { createContext, useContext } from "react";

/**
 * Public context shape consumed by the static subcomponents
 * (`PdfViewer.Toolbar`, `PdfViewer.PageIndicator`, ...) and by any consumer
 * that wants to wire its own controls to the same single source of truth.
 *
 * ## Single source of truth
 *
 * The underlying pdf.js `PDFViewer` instance owns the canonical state
 * (`currentPageNumber`, `currentScale`, `pagesRotation`). The context provider
 * mirrors that state into React by subscribing to the viewer's event bus
 * (`pagechanging`, `scalechanging`, `rotationchanging`, `pagesloaded`).
 *
 * The setters (`setPage`, `setZoom`, `setRotation`) write directly back to the
 * viewer instance, which then re-emits the corresponding event — keeping the
 * imperative ref API (`ref.goToPage`, `ref.setZoom`, `ref.setRotation`) and
 * the context in lock-step automatically. Consumers never need to reconcile
 * the two.
 *
 * ## isLoading
 *
 * `true` while the PDF document is in flight (`pdfDocument === null`). All
 * setters are no-ops in this window because there is no viewer instance to
 * drive. `currentPage` / `totalPages` are `0`, `zoom` is `1`, `rotation`
 * is `0`. Once the document resolves, the provider repopulates the context
 * synchronously on the next render and `isLoading` flips to `false`.
 */
export interface PdfContextValue {
  /** 1-based current page reported by the viewer, or `0` before load. */
  currentPage: number;
  /** Total page count reported by the viewer, or `0` before load. */
  totalPages: number;
  /** Current zoom factor; `1` = 100%. */
  zoom: number;
  /** Current rotation; multiples of 90 only. */
  rotation: 0 | 90 | 180 | 270;
  /**
   * Jump to the given 1-based page. Out-of-range values (`< 1` or
   * `> totalPages`) are silently ignored — UI components should validate
   * input before calling. No-op before the viewer is ready.
   */
  setPage: (page: number) => void;
  /**
   * Set the zoom factor. Non-positive / non-finite values are ignored;
   * pdf.js itself clamps to its supported range. No-op before the viewer
   * is ready.
   */
  setZoom: (zoom: number) => void;
  /**
   * Set the page rotation. Only multiples of 90 are accepted. No-op before
   * the viewer is ready.
   */
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
  /** `true` while the document is still loading. */
  isLoading: boolean;
}

const PdfContext = createContext<PdfContextValue | null>(null);

export const PdfProvider = PdfContext.Provider;

/**
 * Read the current `<PdfViewer />` state and setters.
 *
 * Must be called inside a `<PdfViewer />` subtree (including any of the
 * default subcomponents like `PdfViewer.Toolbar`). Throws synchronously
 * outside that subtree so misuse fails loudly at the first render.
 */
export function usePdfContext(): PdfContextValue {
  const value = useContext(PdfContext);
  if (value === null) {
    throw new Error("usePdfContext must be used within <PdfViewer>");
  }
  return value;
}
