import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "PdfViewer/Basic",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

// Default story: full canvas + text layer. Verify by scrolling with the mouse
// wheel and selecting a paragraph with click-and-drag.
export const Default: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args} />
    </div>
  ),
};
