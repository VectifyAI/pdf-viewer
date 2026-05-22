import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Headless/PinchZoom",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Pinch-zoom is on by default. On desktop, hold Ctrl (Cmd on macOS) and
 * scroll the wheel to zoom; on a trackpad, do a 2-finger pinch (Safari
 * and Chrome both surface trackpad pinch as Ctrl+wheel). On touchscreens,
 * a 2-finger pinch is wired directly through pdf.js's `TouchManager`.
 *
 * The viewer reports the live `--scale-factor` CSS variable on `.pdfViewer`
 * — open DevTools and watch it change as you pinch.
 */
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

/**
 * `enablePinchZoom={false}` lets a consumer fully own zoom gestures (e.g.
 * delegating to a global app-level shortcut). Ctrl+wheel falls through to
 * the browser's default page-zoom; 2-finger touch pinch is a no-op.
 */
export const Disabled: Story = {
  args: {
    url: "/sample.pdf",
    enablePinchZoom: false,
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args} />
    </div>
  ),
};
