import type { Meta, StoryObj } from "@storybook/react-vite";

import { PageIndicator, PdfViewer } from "../../src";

const meta: Meta<typeof PageIndicator> = {
  title: "PageIndicator/ReadOnly",
  component: PageIndicator,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PageIndicator>;

/**
 * Read-only variant. The current page renders as plain text instead of an
 * input — useful for embedded viewers where the host already exposes its own
 * page-jump UI elsewhere (e.g. a sidebar table of contents).
 */
export const ReadOnly: Story = {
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
          <PageIndicator editable={false} />
        </div>
      </PdfViewer>
    </div>
  ),
};
