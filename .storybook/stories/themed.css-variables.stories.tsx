import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Themed/CssVariables",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Demonstrates the two remaining CSS variables exposed by the headless
 * library — `--pdfv-background` (container backdrop) and
 * `--pdfv-highlight-color` (default highlight tint). Every other variable
 * lived on built-in chrome and is now consumer-owned (since the consumer
 * owns the chrome).
 *
 * Wrap the viewer in any element that defines the variables to recolor
 * without touching package CSS.
 */
export const CssVariables: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div
      style={
        {
          position: "absolute",
          inset: 0,
          "--pdfv-background": "#0f172a",
          "--pdfv-highlight-color": "rgb(196 181 253 / 0.45)",
        } as React.CSSProperties
      }
    >
      <PdfViewer {...args} />
    </div>
  ),
};
