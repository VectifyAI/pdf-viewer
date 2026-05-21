import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { PdfCorsError, PdfDecodeError, PdfDownloadError, PdfViewer } from "../../src";

interface CapturedError {
  name: string;
  message: string;
  isDownload: boolean;
  isDecode: boolean;
  isCors: boolean;
}

/**
 * Asks the viewer to load `/not-a-pdf.txt` (a plain-text file served from
 * Storybook's `public/`). pdf.js fetches it successfully but fails to parse
 * the bytes; the classifier maps the resulting `InvalidPDFException` /
 * `UnknownErrorException` to `PdfDecodeError`.
 *
 * Verify the banner reports `instanceof PdfDecodeError: true`.
 */
function InvalidPdfDemo({ url }: { url: string }) {
  const [error, setError] = useState<CapturedError | null>(null);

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
          border: "1px solid #fcd34d",
          borderRadius: 8,
          background: "#fffbeb",
        }}
      >
        <strong style={{ display: "block", marginBottom: 8 }}>
          P4 — error classification: malformed PDF
        </strong>
        {error ? (
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13, color: "#374151" }}>
            <li>
              name: <code>{error.name}</code>
            </li>
            <li>message: {error.message}</li>
            <li>
              instanceof <code>PdfDecodeError</code>: <strong>{String(error.isDecode)}</strong>
            </li>
            <li>
              instanceof <code>PdfDownloadError</code>: {String(error.isDownload)}
            </li>
            <li>
              instanceof <code>PdfCorsError</code>: {String(error.isCors)}
            </li>
          </ul>
        ) : (
          <div style={{ fontSize: 13, color: "#6b7280" }}>Awaiting load result…</div>
        )}
      </div>
      <div style={{ position: "relative" }}>
        <PdfViewer
          url={url}
          onLoadError={(err) => {
            setError({
              name: err.name,
              message: err.message,
              isDownload: err instanceof PdfDownloadError,
              isDecode: err instanceof PdfDecodeError,
              isCors: err instanceof PdfCorsError,
            });
          }}
        />
      </div>
    </div>
  );
}

const meta: Meta<typeof InvalidPdfDemo> = {
  title: "Errors/InvalidPdf",
  component: InvalidPdfDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof InvalidPdfDemo>;

export const Default: Story = {
  args: {
    url: "/not-a-pdf.txt",
  },
};
