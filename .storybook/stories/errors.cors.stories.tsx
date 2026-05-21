import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import {
  classifyPdfError,
  PdfCorsError,
  PdfDecodeError,
  PdfDownloadError,
  PdfViewer,
} from "../../src";

interface CapturedError {
  name: string;
  message: string;
  isDownload: boolean;
  isDecode: boolean;
  isCors: boolean;
  cause: string | undefined;
}

/**
 * CORS errors are tricky to reproduce inside Storybook without spinning up a
 * backend. This story has two paths:
 *
 * 1. **Real load attempt** — points the viewer at a cross-origin URL that
 *    the browser will block (or fail to reach). The resulting
 *    `TypeError: Failed to fetch` is classified by our heuristic as
 *    `PdfDownloadError`, because we deliberately do NOT promote every
 *    `Failed to fetch` to a CORS error — that would over-report. Real
 *    Chrome / Firefox / Safari CORS messages embed the string "CORS" or
 *    "Access-Control-Allow-Origin", which the classifier matches and
 *    promotes to `PdfCorsError`.
 *
 * 2. **Synthesised CORS** button — feeds a hand-crafted CORS-shaped
 *    `TypeError` directly into `classifyPdfError` so reviewers can see the
 *    `PdfCorsError` branch fire deterministically without depending on
 *    browser network state. This is the visual contract test the heuristic
 *    is supposed to pass.
 */
function CorsDemo({ url }: { url: string }) {
  const [error, setError] = useState<CapturedError | null>(null);

  function capture(err: Error) {
    setError({
      name: err.name,
      message: err.message,
      isDownload: err instanceof PdfDownloadError,
      isDecode: err instanceof PdfDecodeError,
      isCors: err instanceof PdfCorsError,
      cause:
        err.cause !== undefined && err.cause !== null
          ? `${(err.cause as Error).name ?? typeof err.cause}: ${
              (err.cause as Error).message ?? String(err.cause)
            }`
          : undefined,
    });
  }

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "grid",
        gridTemplateRows: "auto 1fr",
        gap: 12,
        padding: 16,
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div
        style={{
          padding: 12,
          border: "1px solid #c4b5fd",
          borderRadius: 8,
          background: "#f5f3ff",
        }}
      >
        <strong style={{ display: "block", marginBottom: 8 }}>
          P4 — error classification: CORS
        </strong>
        <button
          type="button"
          onClick={() => {
            // Hand the classifier a CORS-shaped TypeError directly. This is
            // what a real browser produces when blocking a cross-origin
            // PDF fetch.
            const fake = new TypeError(
              "Access-Control-Allow-Origin header is missing on cross-origin response.",
            );
            capture(classifyPdfError(fake, url));
          }}
          style={{
            padding: "6px 12px",
            borderRadius: 6,
            border: "1px solid #8b5cf6",
            background: "#fff",
            cursor: "pointer",
            marginBottom: 8,
          }}
        >
          Simulate CORS error via classifyPdfError()
        </button>
        {error ? (
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13, color: "#374151" }}>
            <li>
              name: <code>{error.name}</code>
            </li>
            <li>message: {error.message}</li>
            <li>
              instanceof <code>PdfCorsError</code>: <strong>{String(error.isCors)}</strong>
            </li>
            <li>
              instanceof <code>PdfDownloadError</code>: {String(error.isDownload)}
            </li>
            <li>
              instanceof <code>PdfDecodeError</code>: {String(error.isDecode)}
            </li>
            {error.cause ? <li>cause: {error.cause}</li> : null}
          </ul>
        ) : (
          <div style={{ fontSize: 13, color: "#6b7280" }}>
            Awaiting load result, or click the button above…
          </div>
        )}
      </div>
      <div style={{ position: "relative" }}>
        <PdfViewer url={url} onLoadError={capture} />
      </div>
    </div>
  );
}

const meta: Meta<typeof CorsDemo> = {
  title: "Errors/Cors",
  component: CorsDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof CorsDemo>;

/**
 * Default URL points to an unreachable cross-origin host so the browser
 * surfaces a fetch failure. Real CORS strings vary by browser; click the
 * "Simulate CORS error" button for a deterministic `PdfCorsError`.
 */
export const Default: Story = {
  args: {
    url: "https://invalid-cors-host.test/sample.pdf",
  },
};
