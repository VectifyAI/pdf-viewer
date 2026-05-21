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
 * Network interruption cannot be triggered from Storybook code — you have to
 * use DevTools Network throttling to simulate a real outage. The instructions
 * panel walks reviewers through the steps; the viewer below shows the
 * classified error once it surfaces.
 *
 * Expected outcome with **Offline** throttling:
 *   - pdf.js rejects `getDocument` with a `TypeError` / `UnknownErrorException`
 *   - The classifier maps it to `PdfDownloadError` (it is not CORS-shaped)
 */
function NetworkInterruptDemo({ url }: { url: string }) {
  const [error, setError] = useState<CapturedError | null>(null);
  const [bumpKey, setBumpKey] = useState(0);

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
          border: "1px solid #93c5fd",
          borderRadius: 8,
          background: "#eff6ff",
        }}
      >
        <strong style={{ display: "block", marginBottom: 8 }}>
          P4 — error classification: network interrupt
        </strong>
        <ol style={{ margin: "0 0 8px 18px", padding: 0, fontSize: 13, color: "#374151" }}>
          <li>Open DevTools → Network tab.</li>
          <li>
            Change throttling from <em>No throttling</em> to <strong>Offline</strong>.
          </li>
          <li>
            Click the <em>Reload viewer</em> button below.
          </li>
          <li>
            Switch throttling back to <em>No throttling</em> when done.
          </li>
        </ol>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setBumpKey((k) => k + 1);
          }}
          style={{
            padding: "6px 12px",
            borderRadius: 6,
            border: "1px solid #3b82f6",
            background: "#fff",
            cursor: "pointer",
          }}
        >
          Reload viewer
        </button>
        <div style={{ marginTop: 8 }}>
          {error ? (
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13, color: "#374151" }}>
              <li>
                name: <code>{error.name}</code>
              </li>
              <li>message: {error.message}</li>
              <li>
                instanceof <code>PdfDownloadError</code>:{" "}
                <strong>{String(error.isDownload)}</strong>
              </li>
              <li>
                instanceof <code>PdfDecodeError</code>: {String(error.isDecode)}
              </li>
              <li>
                instanceof <code>PdfCorsError</code>: {String(error.isCors)}
              </li>
            </ul>
          ) : (
            <div style={{ fontSize: 13, color: "#6b7280" }}>
              Awaiting load result… (offline mode required to see the error)
            </div>
          )}
        </div>
      </div>
      <div style={{ position: "relative" }}>
        <PdfViewer
          key={bumpKey}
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

const meta: Meta<typeof NetworkInterruptDemo> = {
  title: "Errors/NetworkInterrupt",
  component: NetworkInterruptDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof NetworkInterruptDemo>;

export const Default: Story = {
  args: {
    url: "/sample.pdf",
  },
};
