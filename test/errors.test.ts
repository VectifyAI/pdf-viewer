import { describe, expect, it } from "vitest";

import {
  classifyPdfError,
  PdfCorsError,
  PdfDecodeError,
  PdfDownloadError,
  PdfPasswordError,
} from "../src/lib/errors";

const URL = "/sample.pdf";

describe("PdfDownloadError", () => {
  it("is an instance of Error and itself", () => {
    const error = new PdfDownloadError("Boom", { url: "/foo.pdf", status: 404 });
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(PdfDownloadError);
  });

  it("sets name, message, url and status", () => {
    const error = new PdfDownloadError("Not found", {
      url: "/missing.pdf",
      status: 404,
    });
    expect(error.name).toBe("PdfDownloadError");
    expect(error.message).toBe("Not found");
    expect(error.url).toBe("/missing.pdf");
    expect(error.status).toBe(404);
  });

  it("accepts an optional underlying cause", () => {
    const cause = new TypeError("fetch failed");
    const error = new PdfDownloadError("Download failed", {
      url: "/x.pdf",
      cause,
    });
    expect(error.cause).toBe(cause);
  });

  it("survives JSON serialization with custom toJSON", () => {
    const error = new PdfDownloadError("Network", {
      url: "/n.pdf",
      status: 500,
    });
    const json = JSON.parse(JSON.stringify(error));
    expect(json).toMatchObject({
      name: "PdfDownloadError",
      message: "Network",
      url: "/n.pdf",
      status: 500,
    });
  });
});

describe("PdfDecodeError", () => {
  it("is its own subclass of Error", () => {
    const error = new PdfDecodeError("Decode failed", { url: URL });
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(PdfDecodeError);
    expect(error).not.toBeInstanceOf(PdfDownloadError);
  });

  it("survives JSON serialization", () => {
    const error = new PdfDecodeError("Format error", { url: URL });
    const json = JSON.parse(JSON.stringify(error));
    expect(json).toMatchObject({ name: "PdfDecodeError", url: URL });
  });
});

describe("PdfCorsError", () => {
  it("is its own subclass of Error", () => {
    const error = new PdfCorsError("Blocked", { url: URL });
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(PdfCorsError);
    expect(error).not.toBeInstanceOf(PdfDownloadError);
    expect(error).not.toBeInstanceOf(PdfDecodeError);
  });
});

describe("classifyPdfError", () => {
  it("returns already-typed errors unchanged", () => {
    const original = new PdfDownloadError("Boom", { url: URL });
    expect(classifyPdfError(original, URL)).toBe(original);

    const decode = new PdfDecodeError("Decode boom", { url: URL });
    expect(classifyPdfError(decode, URL)).toBe(decode);

    const cors = new PdfCorsError("CORS boom", { url: URL });
    expect(classifyPdfError(cors, URL)).toBe(cors);

    const password = new PdfPasswordError("Password boom", { url: URL });
    expect(classifyPdfError(password, URL)).toBe(password);
  });

  it("maps PasswordException to PdfPasswordError", () => {
    class PasswordException extends Error {
      override name = "PasswordException";
    }
    const raw = new PasswordException("No password given");
    const classified = classifyPdfError(raw, URL);
    expect(classified).toBeInstanceOf(PdfPasswordError);
    expect((classified as PdfPasswordError).url).toBe(URL);
    expect((classified as PdfPasswordError).cause).toBe(raw);
  });

  it("maps MissingPDFException to PdfDownloadError with retained cause", () => {
    class MissingPDFException extends Error {
      override name = "MissingPDFException";
    }
    const raw = new MissingPDFException("Missing PDF (404)");
    const classified = classifyPdfError(raw, URL);
    expect(classified).toBeInstanceOf(PdfDownloadError);
    expect((classified as PdfDownloadError).url).toBe(URL);
    expect((classified as PdfDownloadError).cause).toBe(raw);
    expect(classified.message).toBe("Missing PDF (404)");
  });

  it("maps UnexpectedResponseException to PdfDownloadError and lifts status when present", () => {
    class UnexpectedResponseException extends Error {
      override name = "UnexpectedResponseException";
      status: number;
      constructor(message: string, status: number) {
        super(message);
        this.status = status;
      }
    }
    const raw = new UnexpectedResponseException("Internal Server Error", 500);
    const classified = classifyPdfError(raw, URL) as PdfDownloadError;
    expect(classified).toBeInstanceOf(PdfDownloadError);
    expect(classified.status).toBe(500);
  });

  it("maps InvalidPDFException to PdfDecodeError", () => {
    class InvalidPDFException extends Error {
      override name = "InvalidPDFException";
    }
    const raw = new InvalidPDFException("Invalid PDF structure");
    const classified = classifyPdfError(raw, URL);
    expect(classified).toBeInstanceOf(PdfDecodeError);
    expect((classified as PdfDecodeError).url).toBe(URL);
    expect((classified as PdfDecodeError).cause).toBe(raw);
  });

  it("maps FormatError to PdfDecodeError", () => {
    class FormatError extends Error {
      override name = "FormatError";
    }
    const raw = new FormatError("Bad header");
    const classified = classifyPdfError(raw, URL);
    expect(classified).toBeInstanceOf(PdfDecodeError);
  });

  it("maps UnknownErrorException to PdfDecodeError", () => {
    class UnknownErrorException extends Error {
      override name = "UnknownErrorException";
    }
    const raw = new UnknownErrorException("stream parse error");
    const classified = classifyPdfError(raw, URL);
    expect(classified).toBeInstanceOf(PdfDecodeError);
  });

  it("maps CORS-shaped TypeError to PdfCorsError", () => {
    const raw = new TypeError(
      "Failed to fetch. Cross-Origin Request Blocked: The Same Origin Policy disallows reading the remote resource.",
    );
    const classified = classifyPdfError(raw, URL);
    expect(classified).toBeInstanceOf(PdfCorsError);
    expect((classified as PdfCorsError).cause).toBe(raw);
  });

  it("maps explicit 'blocked by CORS' message to PdfCorsError", () => {
    const raw = new TypeError("blocked by CORS policy");
    expect(classifyPdfError(raw, URL)).toBeInstanceOf(PdfCorsError);
  });

  it("maps generic TypeError (offline / unreachable) to PdfDownloadError, not Cors", () => {
    const raw = new TypeError("Failed to fetch");
    const classified = classifyPdfError(raw, URL);
    expect(classified).toBeInstanceOf(PdfDownloadError);
    expect(classified).not.toBeInstanceOf(PdfCorsError);
  });

  it("maps message-only network signals to PdfDownloadError", () => {
    const raw = new Error("HTTP 404 not found");
    const classified = classifyPdfError(raw, URL);
    expect(classified).toBeInstanceOf(PdfDownloadError);
  });

  it("wraps unknown Error subclasses as PdfDownloadError with cause", () => {
    class WeirdError extends Error {
      override name = "WeirdError";
    }
    const raw = new WeirdError("something else entirely");
    const classified = classifyPdfError(raw, URL);
    expect(classified).toBeInstanceOf(PdfDownloadError);
    expect((classified as PdfDownloadError).cause).toBe(raw);
  });

  it("wraps non-Error rejections (strings, numbers) as PdfDownloadError", () => {
    const classified = classifyPdfError("plain string rejection", URL);
    expect(classified).toBeInstanceOf(PdfDownloadError);
    expect(classified.message).toBe("plain string rejection");

    const num = classifyPdfError(42, URL);
    expect(num).toBeInstanceOf(PdfDownloadError);
  });
});
