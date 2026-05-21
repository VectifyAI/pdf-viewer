import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer, RotationControl } from "../../src";

const meta: Meta<typeof RotationControl> = {
  title: "RotationControl/Click",
  component: RotationControl,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof RotationControl>;

/**
 * Each click advances rotation by 90°. After four clicks the viewer is
 * back at 0°. The button label updates to reflect the current rotation so
 * the user can predict where the next click will land.
 */
export const Click: Story = {
  render: () => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer url="/sample.pdf">
        <div
          style={{
            position: "absolute",
            top: 16,
            right: 16,
            zIndex: 1,
            padding: 8,
            borderRadius: 8,
            background: "rgb(255 255 255 / 0.95)",
            border: "1px solid #e5e7eb",
          }}
        >
          <RotationControl />
        </div>
      </PdfViewer>
    </div>
  ),
};
