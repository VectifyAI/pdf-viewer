import type { Meta, StoryObj } from "@storybook/react-vite";

import { PageIndicator, PdfViewer } from "../../src";

const meta: Meta<typeof PageIndicator> = {
  title: "PageIndicator/Editable",
  component: PageIndicator,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PageIndicator>;

/**
 * Editable variant. Type a page number into the input and press `Enter` (or
 * blur) to jump. `Escape` reverts the draft. Out-of-range values are
 * silently dropped and the input snaps back to the live page.
 */
export const Editable: Story = {
  render: () => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer url="/sample.pdf">
        <div
          style={{
            position: "absolute",
            top: 16,
            left: 16,
            zIndex: 1,
            padding: 8,
            borderRadius: 8,
            background: "rgb(255 255 255 / 0.95)",
            border: "1px solid #e5e7eb",
          }}
        >
          <PageIndicator />
        </div>
      </PdfViewer>
    </div>
  ),
};
