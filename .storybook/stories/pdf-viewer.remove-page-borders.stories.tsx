import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "PdfViewer/ViewerOptions/Remove Page Borders",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    url: "/sample.pdf",
    defaultZoomMode: "page-width",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

// Reference geometry: pdf.js's PDFViewer keeps a 9px transparent border on
// every page and reserves 40px (SCROLLBAR_PADDING) inside page-width's
// scale math, so the rendered page sits ~58px narrower than the container
// and a matte band shows on each side.
export const PdfJsDefault: Story = {
  name: "pdf.js default (matte band visible)",
  render: (args) => (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "#fde68a",
      }}
    >
      <PdfViewer {...args} />
    </div>
  ),
};

// Flush-fill: passing `viewerOptions.removePageBorders` forwards to
// PDFViewer's same-named option, which zeros out hPadding/vPadding in the
// page-width / page-fit / auto scale math. The page sits flush against
// the wrapper edges with no visible matte.
export const RemovePageBordersTrue: Story = {
  name: "removePageBorders: true (flush fill)",
  render: (args) => (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "#fde68a",
      }}
    >
      <PdfViewer {...args} viewerOptions={{ removePageBorders: true }} />
    </div>
  ),
};

// Side-by-side for visual diffing.
export const SideBySide: Story = {
  name: "Side-by-side comparison",
  render: (args) => (
    <div style={{ position: "absolute", inset: 0, display: "flex" }}>
      <div style={{ position: "relative", flex: 1, background: "#fde68a" }}>
        <Label text="default" />
        <PdfViewer {...args} />
      </div>
      <div style={{ position: "relative", flex: 1, background: "#fde68a" }}>
        <Label text="removePageBorders" />
        <PdfViewer {...args} viewerOptions={{ removePageBorders: true }} />
      </div>
    </div>
  ),
};

function Label({ text }: { text: string }) {
  return (
    <div
      style={{
        position: "absolute",
        top: 8,
        left: 8,
        zIndex: 10,
        font: "12px/1 system-ui",
        background: "rgba(0,0,0,0.7)",
        color: "white",
        padding: "4px 8px",
        borderRadius: 4,
      }}
    >
      {text}
    </div>
  );
}
