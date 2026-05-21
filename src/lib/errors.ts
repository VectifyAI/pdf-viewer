/**
 * Error thrown when the PDF document cannot be downloaded from `url`.
 *
 * Used by `<PdfViewer />` to wrap network / 404 / fetch failures before
 * forwarding them through `onLoadError`. Decode and password errors are
 * separate types added in later phases.
 */
export class PdfDownloadError extends Error {
  override readonly name = "PdfDownloadError";
  readonly url: string;
  readonly status?: number;

  constructor(message: string, options: { url: string; status?: number; cause?: unknown }) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.url = options.url;
    this.status = options.status;
  }

  toJSON(): {
    name: string;
    message: string;
    url: string;
    status: number | undefined;
  } {
    return {
      name: this.name,
      message: this.message,
      url: this.url,
      status: this.status,
    };
  }
}
