import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer, usePdfLoadProgress } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "PdfViewer/Headless/usePdfLoadProgress",
  component: PdfViewer,
  parameters: { layout: "fullscreen" },
  args: {
    url: "/sample.pdf",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

// Subscribes to `onProgress` events from pdf.js's loading task. `null` until
// the first event lands; `total === 0` when the server omits Content-Length
// (treat as "unknown" — render indeterminate, not 0%).
function ProgressBar() {
  const progress = usePdfLoadProgress();
  if (!progress) {
    return null;
  }
  const knownTotal = progress.total > 0;
  const pct = knownTotal ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : 0;
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 10,
        font: "12px/1.4 system-ui",
        background: "rgba(255,255,255,0.96)",
        borderBottom: "1px solid #e4e4e7",
        padding: "8px 12px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <strong>Loading PDF…</strong>
        <span>
          {(progress.loaded / 1024).toFixed(1)} KB
          {knownTotal
            ? ` / ${(progress.total / 1024).toFixed(1)} KB (${pct}%)`
            : " / unknown total"}
        </span>
      </div>
      <div
        style={{
          height: 4,
          width: "100%",
          background: "#e4e4e7",
          borderRadius: 2,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: knownTotal ? `${pct}%` : "30%",
            background: "#2563eb",
            transition: "width 120ms linear",
            animation: knownTotal ? undefined : "indeterm 1.2s linear infinite",
          }}
        />
      </div>
      <style>{`@keyframes indeterm { 0% { transform: translateX(-100%);} 100% { transform: translateX(300%);} }`}</style>
    </div>
  );
}

export const Bar: Story = {
  name: "Progress bar with bytes + %",
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        <ProgressBar />
      </PdfViewer>
    </div>
  ),
};
