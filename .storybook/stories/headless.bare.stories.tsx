import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Headless/Bare",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Truly bare invocation — no children, no chrome, no loading slot. Verifies
 * that the minimal headless surface renders a PDF on its own and that the
 * default styling is just the container + page chrome from pdf.js.
 */
export const Bare: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args} />
    </div>
  ),
};
