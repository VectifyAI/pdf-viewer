import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { PdfDownloadError, PdfViewer } from "../../src";

interface DemoState {
  status: "pending" | "error";
  errorName?: string;
  errorMessage?: string;
  isPdfDownloadError?: boolean;
}

function LoadErrorDemo({ url }: { url: string }) {
  const [state, setState] = useState<DemoState>({ status: "pending" });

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
          border: "1px solid #e5e7eb",
          borderRadius: 8,
          background: "#fafafa",
        }}
      >
        <strong>onLoadError observer</strong>
        <div style={{ marginTop: 8, fontSize: 13, color: "#374151" }}>
          {state.status === "pending"
            ? "Awaiting load result..."
            : `Caught: ${state.errorName} — ${state.errorMessage} (instanceof PdfDownloadError: ${String(
                state.isPdfDownloadError,
              )})`}
        </div>
      </div>
      <div style={{ position: "relative" }}>
        <PdfViewer
          url={url}
          onLoadError={(error) =>
            setState({
              status: "error",
              errorName: error.name,
              errorMessage: error.message,
              isPdfDownloadError: error instanceof PdfDownloadError,
            })
          }
        />
      </div>
    </div>
  );
}

const meta: Meta<typeof LoadErrorDemo> = {
  title: "PdfViewer/LoadError404",
  component: LoadErrorDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof LoadErrorDemo>;

// Loading a URL that returns 404 must produce a `PdfDownloadError` via the
// `onLoadError` callback. The banner above the viewer records what arrived.
export const NotFound: Story = {
  args: {
    url: "/does-not-exist.pdf",
  },
};
