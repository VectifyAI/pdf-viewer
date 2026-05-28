import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "PdfViewer/ViewerOptions/Page Colors",
  component: PdfViewer,
  parameters: { layout: "fullscreen" },
  args: {
    url: "/sample.pdf",
    defaultZoomMode: "page-width",
    viewerOptions: { removePageBorders: true },
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

// Pdf.js's `pageColors` rewrites the raster pipeline's white/black anchors,
// so text stays crisp instead of going through a CSS filter pass. Useful
// for native dark mode without inverting embedded photographs.
export const DarkMode: Story = {
  name: "Dark mode (#0f0f0f / #e7e7e7)",
  render: (args) => (
    <div style={{ position: "absolute", inset: 0, background: "#0a0a0a" }}>
      <PdfViewer
        {...args}
        viewerOptions={{
          removePageBorders: true,
          pageColors: { background: "#0f0f0f", foreground: "#e7e7e7" },
        }}
      />
    </div>
  ),
};

// Sepia / paperback tint. Same prop shape, different palette.
export const Sepia: Story = {
  name: "Sepia (#f4ecd8 / #5b4636)",
  render: (args) => (
    <div style={{ position: "absolute", inset: 0, background: "#e6dbc1" }}>
      <PdfViewer
        {...args}
        viewerOptions={{
          removePageBorders: true,
          pageColors: { background: "#f4ecd8", foreground: "#5b4636" },
        }}
      />
    </div>
  ),
};

// Diff vs the default white-on-black render. Left pane: no pageColors;
// right: dark-mode pageColors. Confirm the right side's text reads as
// rasterised at the lighter foreground (not a CSS filter trick).
export const SideBySide: Story = {
  name: "Default vs dark pageColors",
  render: (args) => (
    <div style={{ position: "absolute", inset: 0, display: "flex" }}>
      <div style={{ position: "relative", flex: 1, background: "#0a0a0a" }}>
        <Label text="no pageColors" />
        <PdfViewer {...args} />
      </div>
      <div style={{ position: "relative", flex: 1, background: "#0a0a0a" }}>
        <Label text="dark pageColors" />
        <PdfViewer
          {...args}
          viewerOptions={{
            removePageBorders: true,
            pageColors: { background: "#0f0f0f", foreground: "#e7e7e7" },
          }}
        />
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
        background: "rgba(255,255,255,0.85)",
        color: "#0a0a0a",
        padding: "4px 8px",
        borderRadius: 4,
      }}
    >
      {text}
    </div>
  );
}
