/**
 * Phase 1 props subset. Controlled-page / imperative handle / highlight / scroll
 * sync props arrive in later phases — see `docs/roadmap.md`.
 */
export interface PdfViewerProps {
  /** PDF source URL. When `undefined` the viewer renders an empty container. */
  url: string | undefined;

  /** Extra class on the outermost container element. */
  className?: string;

  /** Render the selectable text layer above each page. Default `true`. */
  renderTextLayer?: boolean;

  /** Render the annotation layer (links, forms). Default `false`. */
  renderAnnotationLayer?: boolean;

  /**
   * Fired once when the document has finished loading. `numPages` is the total
   * page count reported by pdf.js.
   */
  onLoadSuccess?: (numPages: number) => void;

  /**
   * Fired when the document fails to download or parse. The error passed in
   * will be a `PdfDownloadError` for HTTP / network failures; other error
   * subtypes arrive in P4.
   */
  onLoadError?: (error: Error) => void;
}
