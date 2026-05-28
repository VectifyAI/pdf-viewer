/**
 * Error hierarchy surfaced through `onLoadError`. Branch on `instanceof` for
 * retry/UX logic; the raw upstream error is preserved as `.cause`.
 * Classification is centralized in {@link classifyPdfError}.
 */

interface PdfLoadErrorOptions {
  url?: string;
  cause?: unknown;
}

/** HTTP 4xx/5xx, missing file, or generic network failure. */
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

/** Response arrived but pdf.js could not parse it as a PDF. */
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
 * Encrypted PDF where decryption failed (wrong / missing password). Branch
 * on this to prompt the user for a password rather than retrying the fetch.
 */
export class PdfPasswordError extends Error {
  override readonly name = "PdfPasswordError";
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
 * Browser blocked the fetch on CORS grounds. pdf.js surfaces this as a bare
 * `TypeError`; the dedicated subclass lets consumers tell "needs a proxy"
 * apart from "transient network blip" without inspecting `cause.message`.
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
 * Single classification entry point for `getDocument(...).promise` rejections.
 * First match wins:
 *
 *   1. Already classified — pass through.
 *   2. `PasswordException` → Password.
 *   3. `MissingPDFException` / `UnexpectedResponseException` → Download.
 *   4. `InvalidPDFException` / `FormatError` / `UnknownErrorException` → Decode.
 *   5. `TypeError` with CORS-shaped message → Cors.
 *   6. `TypeError` or network-keyword message → Download.
 *   7. Other `Error` or non-Error → Download with `cause`.
 */
export function classifyPdfError(rawError: unknown, url: string): Error {
  if (
    rawError instanceof PdfDownloadError ||
    rawError instanceof PdfDecodeError ||
    rawError instanceof PdfCorsError ||
    rawError instanceof PdfPasswordError
  ) {
    return rawError;
  }

  if (rawError instanceof Error) {
    const name = rawError.name ?? "";
    const message = rawError.message ?? "";

    if (name === "PasswordException") {
      return new PdfPasswordError(message || "Password required to decrypt PDF", {
        url,
        cause: rawError,
      });
    }

    if (name === "MissingPDFException" || name === "UnexpectedResponseException") {
      const status = readNumericStatus(rawError);
      return new PdfDownloadError(message || "Failed to download PDF", {
        url,
        status,
        cause: rawError,
      });
    }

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

    if (name === "TypeError" && looksLikeCorsMessage(message)) {
      return new PdfCorsError(message || "Cross-origin request blocked", {
        url,
        cause: rawError,
      });
    }

    if (name === "TypeError" || /\b(404|fetch|network|missing)\b/i.test(message)) {
      const status = readNumericStatus(rawError);
      return new PdfDownloadError(message || "Failed to download PDF", {
        url,
        status,
        cause: rawError,
      });
    }

    return new PdfDownloadError(message || "Failed to load PDF document", {
      url,
      cause: rawError,
    });
  }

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
  // Conservative match — bare "Failed to fetch" is also what pdf.js throws
  // for plain offline / dropped connections, so we don't treat it as CORS.
  return /\bCORS\b|cross[- ]origin|Access-Control-Allow-Origin|blocked by CORS|Origin .* is not allowed/i.test(
    message,
  );
}
