import { getDocument, type PDFDocumentProxy } from "pdfjs-dist";
import { useState } from "react";

import { PdfCanvasHost } from "./components/pdf-canvas-host";
import { useMountEffect } from "./hooks/use-mount-effect";
import { PdfDownloadError } from "./lib/errors";
import type { PdfViewerProps } from "./types";

const CONTAINER_BASE_CLASS = "pdfv-container";

/**
 * Phase 1 entry point. Renders a single PDF document loaded over HTTP via
 * pdf.js's `getDocument`, scoped to one `url`. Higher-level concerns —
 * controlled pages, imperative handle, highlights, toolbar — arrive in
 * subsequent phases.
 */
export function PdfViewer(props: PdfViewerProps) {
  if (!props.url) {
    // No URL → render an empty, stable container. Avoids mounting pdf.js with
    // nothing to load.
    return <div className={[CONTAINER_BASE_CLASS, props.className].filter(Boolean).join(" ")} />;
  }

  // Force a clean remount whenever the URL or render-layer flags change. This
  // lets `useMountEffect` inside `PdfViewerSession` stay free of dependency
  // arrays while still reacting to prop changes.
  const sessionKey = [
    props.url,
    props.renderTextLayer === false ? "no-text" : "text",
    props.renderAnnotationLayer === true ? "annot" : "no-annot",
  ].join("|");

  return <PdfViewerSession key={sessionKey} {...props} url={props.url} />;
}

interface PdfViewerSessionProps extends Omit<PdfViewerProps, "url"> {
  url: string;
}

function PdfViewerSession({
  url,
  className,
  renderTextLayer = true,
  renderAnnotationLayer = false,
  onLoadSuccess,
  onLoadError,
}: PdfViewerSessionProps) {
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);

  useMountEffect(() => {
    let cancelled = false;
    const loadingTask = getDocument(url);

    loadingTask.promise.then(
      (doc) => {
        if (cancelled) {
          // Effect cleanup ran first; release the document we just got.
          doc.destroy();
          return;
        }
        setPdfDocument(doc);
        onLoadSuccess?.(doc.numPages);
      },
      (rawError: unknown) => {
        if (cancelled) {
          return;
        }
        onLoadError?.(toPdfDownloadError(rawError, url));
      },
    );

    return () => {
      cancelled = true;
      // `destroy()` is safe to call before or after the promise resolves; it
      // also tears down the worker side-channel for this loading task.
      loadingTask.destroy().catch(() => {
        // Swallow destroy errors during cleanup — nothing for the caller to
        // act on at this point.
      });
    };
  });

  const containerClassName = [CONTAINER_BASE_CLASS, className].filter(Boolean).join(" ");

  if (!pdfDocument) {
    // Hold the viewport open while the document is in flight. Mounting
    // `PdfCanvasHost` with a null document was the Phase 1 bug — its mount
    // effect ran once with no doc, and `useMountEffect` would not re-run when
    // the doc resolved later, leaving pdf.js with nothing to render. Deferring
    // the mount until the document is ready means `PdfCanvasHost`'s mount
    // effect always sees a real `PDFDocumentProxy`.
    return <div className={containerClassName} aria-busy="true" />;
  }

  return (
    <PdfCanvasHost
      pdfDocument={pdfDocument}
      renderTextLayer={renderTextLayer}
      renderAnnotationLayer={renderAnnotationLayer}
      className={containerClassName}
    />
  );
}

function toPdfDownloadError(error: unknown, url: string): Error {
  if (error instanceof PdfDownloadError) {
    return error;
  }
  // pdf.js wraps HTTP failures in classes whose name we can sniff without
  // taking a hard dep on its internal error hierarchy (see `MissingPDFException`,
  // `UnexpectedResponseException`). Anything that walks like a download error
  // becomes a `PdfDownloadError`; structured parse / decode errors stay as-is
  // and will be properly classified in P4.
  if (error instanceof Error) {
    const name = error.name ?? "";
    const message = error.message ?? "Failed to load PDF document";
    const isDownload =
      name === "MissingPDFException" ||
      name === "UnexpectedResponseException" ||
      name === "TypeError" || // fetch network failures in browsers
      /\b(404|fetch|network|missing)\b/i.test(message);
    if (isDownload) {
      const status = readNumericStatus(error);
      return new PdfDownloadError(message, { url, status, cause: error });
    }
    return error;
  }
  return new PdfDownloadError(String(error), { url, cause: error });
}

function readNumericStatus(error: Error): number | undefined {
  const candidate = (error as unknown as { status?: unknown }).status;
  return typeof candidate === "number" ? candidate : undefined;
}
