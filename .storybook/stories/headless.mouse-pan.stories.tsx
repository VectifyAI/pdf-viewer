import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef } from "react";

import { PdfViewer, type PdfViewerHandle } from "../../src";

/**
 * Click-and-drag panning when zoomed past 100%. At scale <= 1 the viewer
 * is inert (text selection + default cursor preserved). Click "Zoom 2x"
 * then drag the page — the cursor switches to `grab` / `grabbing` and the
 * container scrolls. `enableMousePan={false}` opts out entirely.
 */
function MousePanDemo({ url, enableMousePan }: { url: string; enableMousePan?: boolean }) {
  const viewerRef = useRef<PdfViewerHandle>(null);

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
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <button type="button" onClick={() => viewerRef.current?.setZoom(1)}>
          Zoom 100%
        </button>
        <button type="button" onClick={() => viewerRef.current?.setZoom(2)}>
          Zoom 2x
        </button>
        <button type="button" onClick={() => viewerRef.current?.setZoom(3)}>
          Zoom 3x
        </button>
        <span style={{ marginLeft: "auto", fontSize: 13, color: "#374151" }}>
          enableMousePan = {String(enableMousePan ?? true)}
        </span>
      </div>
      <div style={{ position: "relative", overflow: "hidden" }}>
        <PdfViewer ref={viewerRef} url={url} enableMousePan={enableMousePan} />
      </div>
    </div>
  );
}

const meta: Meta<typeof MousePanDemo> = {
  title: "Headless/MousePan",
  component: MousePanDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof MousePanDemo>;

export const Default: Story = {
  args: {
    url: "/sample.pdf",
  },
};

export const Disabled: Story = {
  args: {
    url: "/sample.pdf",
    enableMousePan: false,
  },
};
