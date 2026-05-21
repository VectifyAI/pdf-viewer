/**
 * Error hierarchy surfaced by `<PdfViewer />` through `onLoadError`.
 *
 * P1 introduced {@link PdfDownloadError}. P4 splits the original "anything
 * that goes wrong" branch into three concrete subclasses so consumers can
 * branch their retry / surface logic on `instanceof`:
 *
 *   - {@link PdfDownloadError} — HTTP 4xx/5xx, missing file, fetch network
 *     failure that does NOT look like CORS.
 *   - {@link PdfDecodeError} — pdf.js reached the bytes but they don't parse
 *     as a valid PDF (`InvalidPDFException`, `FormatError`, etc.).
 *   - {@link PdfCorsError} — the browser blocked the cross-origin fetch
 *     (server returned no / wrong `Access-Control-Allow-Origin` header).
 *
 * All three keep the original `cause`. Classification is centralized in
 * {@link classifyPdfError} — every code path that needs to surface a load
 * failure should funnel through that function so the heuristic only lives in
 * one place.
 */

interface PdfLoadErrorOptions {
  url?: string;
  cause?: unknown;
}

/**
 * Error thrown when the PDF document cannot be downloaded from `url`.
 *
 * Used by `<PdfViewer />` to wrap network / 404 / fetch failures before
 * forwarding them through `onLoadError`. Decode and CORS errors are separate
 * types — see {@link PdfDecodeError} and {@link PdfCorsError}.
 */
export class PdfDownloadError extends Error {
  override readonly name = "PdfDownloadError";
  readonly url: string | undefined;
  readonly status: number | undefined;

  constructor(message: string, options: PdfLoadErrorOptions & { status?: number } = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.url = options.url;
    this.status = options.status;
  }

  toJSON(): {
    name: string;
    message: string;
    url: string | undefined;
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

/**
 * Error thrown when pdf.js downloaded the response but could not parse it as
 * a PDF document (truncated file, wrong MIME type that still resolved, etc.).
 */
export class PdfDecodeError extends Error {
  override readonly name = "PdfDecodeError";
  readonly url: string | undefined;

  constructor(message: string, options: PdfLoadErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.url = options.url;
  }

  toJSON(): { name: string; message: string; url: string | undefined } {
    return { name: this.name, message: this.message, url: this.url };
  }
}

/**
 * Error thrown when the browser blocks the PDF fetch on CORS grounds.
 *
 * pdf.js itself surfaces this as a `TypeError` from the underlying `fetch`
 * call — the dedicated subclass lets consumers tell "needs a proxy" apart
 * from "transient network blip" without inspecting `cause.message`.
 */
export class PdfCorsError extends Error {
  override readonly name = "PdfCorsError";
  readonly url: string | undefined;

  constructor(message: string, options: PdfLoadErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.url = options.url;
  }

  toJSON(): { name: string; message: string; url: string | undefined } {
    return { name: this.name, message: this.message, url: this.url };
  }
}

/**
 * Single classification entry point for everything `<PdfViewer />` might
 * receive from pdf.js's `getDocument(...).promise` rejection.
 *
 * Heuristic — applied in order, first match wins:
 *
 *   1. Already a typed `Pdf*Error` — pass through. Avoids double-wrapping
 *      when a caller funnels their own classified error back through.
 *   2. `name === "MissingPDFException"` or `"UnexpectedResponseException"` —
 *      pdf.js's wrapper for HTTP 4xx/5xx and connection failures. Status
 *      sometimes lives on the error as `.status`; we read it defensively.
 *   3. `name === "InvalidPDFException"`, `"FormatError"`, or
 *      `"UnknownErrorException"` (the last is what pdf.js throws for "the
 *      bytes don't decompress / aren't a stream") — these are decode-side.
 *   4. `TypeError` whose message looks CORS-shaped — `"CORS"`, `"blocked"`,
 *      `"cross-origin"`, or browser-specific strings like `"Failed to fetch"`
 *      paired with absolute non-same-origin URLs. We intentionally do NOT
 *      try to walk Document.referrer / window.location here — that pulls in
 *      jsdom edge cases without buying much accuracy. The message probe is
 *      good enough in practice; consumers who care can branch on
 *      `error.cause`.
 *   5. `TypeError` that does NOT look CORS — generic fetch / network
 *      failure, mapped to {@link PdfDownloadError}.
 *   6. Anything else — wrap as {@link PdfDownloadError} with the raw error
 *      retained as `cause`. We deliberately do NOT pass through arbitrary
 *      errors uncast: the public `onLoadError` callback's contract is "you
 *      receive one of our error subclasses or a generic Error", and silently
 *      forwarding a `SecurityError` or DOM exception would surprise
 *      consumers.
 *
 * @param rawError The value passed to the `.promise.catch` of `getDocument`.
 * @param url      The URL that was being loaded. Carried into the resulting
 *                 error so downstream UIs can show "couldn't load /foo.pdf"
 *                 without threading the URL through their own state.
 */
export function classifyPdfError(rawError: unknown, url: string): Error {
  // Rule 1: already classified.
  if (
    rawError instanceof PdfDownloadError ||
    rawError instanceof PdfDecodeError ||
    rawError instanceof PdfCorsError
  ) {
    return rawError;
  }

  if (rawError instanceof Error) {
    const name = rawError.name ?? "";
    const message = rawError.message ?? "";

    // Rule 2: download-side pdf.js exceptions.
    if (name === "MissingPDFException" || name === "UnexpectedResponseException") {
      const status = readNumericStatus(rawError);
      return new PdfDownloadError(message || "Failed to download PDF", {
        url,
        status,
        cause: rawError,
      });
    }

    // Rule 3: decode-side pdf.js exceptions.
    if (
      name === "InvalidPDFException" ||
      name === "FormatError" ||
      name === "UnknownErrorException"
    ) {
      return new PdfDecodeError(message || "Failed to decode PDF", {
        url,
        cause: rawError,
      });
    }

    // Rule 4: CORS-shaped TypeError from the underlying fetch.
    if (name === "TypeError" && looksLikeCorsMessage(message)) {
      return new PdfCorsError(message || "Cross-origin request blocked", {
        url,
        cause: rawError,
      });
    }

    // Rule 5: generic network-shaped error.
    if (name === "TypeError" || /\b(404|fetch|network|missing)\b/i.test(message)) {
      const status = readNumericStatus(rawError);
      return new PdfDownloadError(message || "Failed to download PDF", {
        url,
        status,
        cause: rawError,
      });
    }

    // Rule 6: any other Error — wrap as Download. Consumers that need the
    // original can read `error.cause`.
    return new PdfDownloadError(message || "Failed to load PDF document", {
      url,
      cause: rawError,
    });
  }

  // Non-Error rejection (string, number, plain object). Stringify defensively
  // and surface as a Download error.
  return new PdfDownloadError(String(rawError), { url, cause: rawError });
}

function readNumericStatus(error: Error): number | undefined {
  const candidate = (error as unknown as { status?: unknown }).status;
  return typeof candidate === "number" ? candidate : undefined;
}

function looksLikeCorsMessage(message: string): boolean {
  if (!message) {
    return false;
  }
  // Match the common phrases each browser uses. Chrome / Edge phrase the
  // failure as "blocked by CORS policy"; Safari uses "Origin <x> is not
  // allowed by Access-Control-Allow-Origin"; Firefox uses
  // "CORS request did not succeed". We keep this list conservative — a
  // generic "Failed to fetch" alone is NOT considered CORS because that's
  // also what pdf.js throws for plain offline / dropped connections, which
  // belong in `PdfDownloadError`.
  return /\bCORS\b|cross[- ]origin|Access-Control-Allow-Origin|blocked by CORS|Origin .* is not allowed/i.test(
    message,
  );
}
