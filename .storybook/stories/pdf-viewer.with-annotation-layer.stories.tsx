import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "PdfViewer/WithAnnotationLayer",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    renderAnnotationLayer: {
      control: "boolean",
    },
    renderTextLayer: {
      control: "boolean",
    },
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

// The fixture PDF includes a URL annotation on page 3. With
// `renderAnnotationLayer={true}` the link is clickable; with `false` it falls
// back to plain text. Use the Controls panel to flip the prop live.
export const Default: Story = {
  args: {
    url: "/sample.pdf",
    renderAnnotationLayer: true,
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args} />
    </div>
  ),
};
