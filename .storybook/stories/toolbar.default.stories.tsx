import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Toolbar/Default",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Default toolbar mounted at the bottom of the viewer. Verify by:
 *
 * 1. Page indicator shows `1 / 3` after the document loads.
 * 2. Clicking the next/prev buttons advances the page; the input mirrors.
 * 3. Typing `2` + Enter jumps to page 2.
 * 4. Zoom +/- changes the percent label and scales the canvas.
 * 5. Clicking the `100%` button resets to 100%.
 * 6. Rotate cycles through 90° → 180° → 270° → 0°.
 */
export const Default: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        <PdfViewer.Toolbar />
      </PdfViewer>
    </div>
  ),
};
