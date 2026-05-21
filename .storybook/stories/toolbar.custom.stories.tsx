import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer, usePdfContext, ZoomControls } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Toolbar/Custom",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Custom toolbar: consumers don't have to use `<PdfViewer.Toolbar />` at all.
 * They can compose subcomponents (`<ZoomControls />`) alongside their own
 * markup, all sharing the same `usePdfContext()` state. This story drops the
 * default toolbar entirely and builds its own — useful when the host wants
 * a side rail, a floating control cluster, or any layout that doesn't fit
 * the default top/bottom strip.
 */
function CustomPageBadge() {
  const { currentPage, totalPages } = usePdfContext();
  return (
    <output
      aria-label="Current page"
      style={{
        padding: "8px 12px",
        borderRadius: 6,
        background: "rgb(15 23 42 / 0.8)",
        color: "white",
        fontSize: 13,
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      Page {currentPage} of {totalPages}
    </output>
  );
}

export const Custom: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        {/* Free-form positioning — both children consume the same context. */}
        <div
          style={{
            position: "absolute",
            top: 16,
            right: 16,
            zIndex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            alignItems: "flex-end",
          }}
        >
          <CustomPageBadge />
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: "rgb(15 23 42 / 0.8)",
              color: "white",
            }}
          >
            <ZoomControls />
          </div>
        </div>
      </PdfViewer>
    </div>
  ),
};
