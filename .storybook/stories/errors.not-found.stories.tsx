import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { PdfCorsError, PdfDecodeError, PdfDownloadError, PdfViewer } from "../../src";

interface CapturedError {
  name: string;
  message: string;
  url: string | undefined;
  status: number | undefined;
  isDownload: boolean;
  isDecode: boolean;
  isCors: boolean;
}

function NotFoundDemo({ url }: { url: string }) {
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
          border: "1px solid #fca5a5",
          borderRadius: 8,
          background: "#fef2f2",
        }}
      >
        <strong style={{ display: "block", marginBottom: 8 }}>
          P4 — error classification: not found
        </strong>
        {error ? (
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13, color: "#374151" }}>
            <li>
              name: <code>{error.name}</code>
            </li>
            <li>message: {error.message}</li>
            <li>
              url: <code>{error.url ?? "—"}</code>
            </li>
            <li>status: {error.status ?? "—"}</li>
            <li>
              instanceof <code>PdfDownloadError</code>: {String(error.isDownload)}
            </li>
            <li>
              instanceof <code>PdfDecodeError</code>: {String(error.isDecode)}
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
              url: (err as PdfDownloadError).url,
              status: (err as PdfDownloadError).status,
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

const meta: Meta<typeof NotFoundDemo> = {
  title: "Errors/NotFound",
  component: NotFoundDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof NotFoundDemo>;

/**
 * Loading a URL that returns 404 must produce a `PdfDownloadError` via the
 * `onLoadError` callback. Use Storybook's reload control (or the URL prop) to
 * re-trigger the load; the banner above the viewer records what arrived.
 */
export const Default: Story = {
  args: {
    url: "/does-not-exist.pdf",
  },
};
