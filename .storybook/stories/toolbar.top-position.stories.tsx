import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Toolbar/TopPosition",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Toolbar pinned to the top edge of the viewer container. Functionally
 * identical to the bottom variant; only the `data-position` attribute and
 * the border placement differ.
 */
export const TopPosition: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        <PdfViewer.Toolbar position="top" />
      </PdfViewer>
    </div>
  ),
};
