import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

/**
 * Uncontrolled mode: the parent does not own the page number. `defaultPage`
 * is consulted exactly once on mount and the viewer manages all subsequent
 * navigation (scroll, future toolbar, imperative `ref.goToPage`).
 *
 * NOTE — Changing `defaultPage` via the Storybook Controls panel will appear
 * to be a no-op while the story stays mounted. To see a new initial page
 * take effect, click "Remount Story" in the toolbar above the canvas (or
 * trigger a full reload). This matches the production contract:
 * `defaultPage` is an initial-only prop.
 */
const meta: Meta<typeof PdfViewer> = {
  title: "PageControl/Uncontrolled",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    defaultPage: {
      control: { type: "number", min: 1 },
      description:
        "Initial page on mount. Change requires remount to take effect (see story description).",
    },
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

export const DefaultPage2: Story = {
  args: {
    url: "/sample.pdf",
    defaultPage: 2,
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args} />
    </div>
  ),
};
