import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer, ZoomControls } from "../../src";

const meta: Meta<typeof ZoomControls> = {
  title: "ZoomControls/Presets",
  component: ZoomControls,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof ZoomControls>;

/**
 * `presets` override the default `[0.5, 1, 1.5, 2]` set. The dropdown shows
 * every supplied value rendered as `Math.round(p * 100)%`.
 */
export const Presets: Story = {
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
          <ZoomControls presets={[0.25, 0.5, 1, 2, 4]} />
        </div>
      </PdfViewer>
    </div>
  ),
};
