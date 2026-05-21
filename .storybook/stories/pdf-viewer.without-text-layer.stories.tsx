import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "PdfViewer/WithoutTextLayer",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

// `renderTextLayer={false}` — pages still render as canvases but no text
// selection is possible. Hover should NOT switch to the I-beam cursor.
export const Default: Story = {
  args: {
    url: "/sample.pdf",
    renderTextLayer: false,
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args} />
    </div>
  ),
};
