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
 * Demonstrates theme overrides via CSS variables. The wrapper sets
 * `--pdfv-border`, `--pdfv-toolbar-bg`, `--pdfv-toolbar-fg`,
 * `--pdfv-highlight-color`, and `--pdfv-background` — each plumbs through
 * the corresponding `:where(.pdfv-*)` rule without a remount. Edit the
 * style block in the story source to see the changes take effect live in
 * dev mode.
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
          // CSS variables defined inline so storybook's args panel can later
          // be wired to drive them via a controls panel if desired. They
          // override the defaults baked into `src/styles.css`.
          "--pdfv-border": "#7c3aed",
          "--pdfv-toolbar-bg": "#1e1b4b",
          "--pdfv-toolbar-fg": "#e0e7ff",
          "--pdfv-toolbar-button-bg": "#312e81",
          "--pdfv-toolbar-button-hover-bg": "#3730a3",
          "--pdfv-background": "#0f172a",
          "--pdfv-focus-ring": "#a78bfa",
          "--pdfv-highlight-color": "rgb(196 181 253 / 0.4)",
        } as React.CSSProperties
      }
    >
      <PdfViewer {...args}>
        <PdfViewer.Toolbar />
      </PdfViewer>
    </div>
  ),
};
