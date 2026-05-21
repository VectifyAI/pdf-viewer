import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer, ZoomControls } from "../../src";

const meta: Meta<typeof ZoomControls> = {
  title: "ZoomControls/Default",
  component: ZoomControls,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof ZoomControls>;

/**
 * Standalone zoom controls hosted inside a regular `<PdfViewer>`.
 * Demonstrates that subcomponents can be mounted independently of the
 * default toolbar.
 */
export const Default: Story = {
  render: () => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer url="/sample.pdf">
        <div
          style={{
            position: "absolute",
            bottom: 16,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 1,
            padding: 8,
            borderRadius: 8,
            background: "rgb(255 255 255 / 0.95)",
            border: "1px solid #e5e7eb",
            boxShadow: "0 4px 12px rgb(0 0 0 / 0.08)",
          }}
        >
          <ZoomControls />
        </div>
      </PdfViewer>
    </div>
  ),
};
