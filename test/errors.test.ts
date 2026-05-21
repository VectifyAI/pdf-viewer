import { describe, expect, it } from "vitest";

import { PdfDownloadError } from "../src/lib/errors";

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
