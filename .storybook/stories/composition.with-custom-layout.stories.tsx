import type { Meta, StoryObj } from "@storybook/react-vite";

import { PageIndicator, PdfViewer, RotationControl, usePdfContext, ZoomControls } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Composition/WithCustomLayout",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Companion sidebar consuming `usePdfContext()`. Lives entirely in the
 * consumer's tree — no special slot, no plugin registration. Goes to show
 * the context is the only contract; subcomponents can interleave with
 * arbitrary host UI.
 */
function Sidebar() {
  const { currentPage, totalPages, zoom, rotation, isLoading } = usePdfContext();
  return (
    <aside
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        bottom: 0,
        width: 220,
        padding: 16,
        background: "rgb(248 250 252 / 0.95)",
        borderRight: "1px solid #e5e7eb",
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: 13,
        color: "#1f2937",
        zIndex: 1,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Document</h2>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 12px" }}>
        <dt>Page</dt>
        <dd style={{ margin: 0, fontVariantNumeric: "tabular-nums" }}>
          {currentPage} / {totalPages}
        </dd>
        <dt>Zoom</dt>
        <dd style={{ margin: 0, fontVariantNumeric: "tabular-nums" }}>{Math.round(zoom * 100)}%</dd>
        <dt>Rotation</dt>
        <dd style={{ margin: 0, fontVariantNumeric: "tabular-nums" }}>{rotation}°</dd>
        <dt>Status</dt>
        <dd style={{ margin: 0 }}>{isLoading ? "Loading…" : "Ready"}</dd>
      </dl>
      <PageIndicator />
      <ZoomControls />
      <RotationControl />
    </aside>
  );
}

/**
 * Sidebar + viewer composition. Both live inside the same `<PdfViewer>`, so
 * the sidebar's reads of `usePdfContext()` mirror the toolbar (here also
 * rendered inside the sidebar) in real time — same single source of truth.
 */
export const WithCustomLayout: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        <Sidebar />
      </PdfViewer>
    </div>
  ),
};
