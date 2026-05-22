import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer, usePdfDocument } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Headless/LoadingChildren",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * The headless library no longer ships a default skeleton. Consumers
 * provide their own loading UI by reading `usePdfDocument().isLoading` and
 * rendering whatever they want — text, spinner, design-system specific
 * shimmer, etc.
 *
 * `children` are rendered during loading too (the entire `<PdfViewer>`
 * subtree is mounted with `isLoading=true` first, then flips to `false`),
 * so we can just render the same overlay conditionally.
 */
function LoadingOverlay() {
  const { isLoading } = usePdfDocument();
  if (!isLoading) return null;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 2,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgb(15 23 42 / 0.4)",
        color: "white",
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: 14,
      }}
    >
      <span
        style={{
          padding: "10px 18px",
          background: "rgb(15 23 42 / 0.85)",
          borderRadius: 8,
        }}
      >
        Loading document…
      </span>
    </div>
  );
}

export const LoadingChildren: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        <LoadingOverlay />
      </PdfViewer>
    </div>
  ),
};
