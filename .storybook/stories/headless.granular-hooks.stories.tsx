import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer, usePdfDocument, usePdfPage, usePdfRotation, usePdfZoom } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Headless/GranularHooks",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Each readout below uses exactly one granular hook. They live as siblings
 * with no shared parent re-render — useful as a reference for consumers
 * deciding which hook to import.
 */
function PageReadout() {
  const { currentPage, totalPages } = usePdfPage();
  return (
    <Card title="usePdfPage">
      {currentPage} / {totalPages}
    </Card>
  );
}

function ZoomReadout() {
  const { zoom } = usePdfZoom();
  return <Card title="usePdfZoom">{Math.round(zoom * 100)}%</Card>;
}

function RotationReadout() {
  const { rotation } = usePdfRotation();
  return <Card title="usePdfRotation">{rotation}°</Card>;
}

function DocumentReadout() {
  const { isLoading } = usePdfDocument();
  return <Card title="usePdfDocument">{isLoading ? "loading" : "ready"}</Card>;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "rgb(15 23 42 / 0.85)",
        color: "white",
        borderRadius: 8,
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: 12,
        minWidth: 140,
      }}
    >
      <div style={{ opacity: 0.7, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 16, fontVariantNumeric: "tabular-nums" }}>{children}</div>
    </div>
  );
}

export const GranularHooks: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        <div
          style={{
            position: "absolute",
            top: 16,
            right: 16,
            zIndex: 2,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <PageReadout />
          <ZoomReadout />
          <RotationReadout />
          <DocumentReadout />
        </div>
      </PdfViewer>
    </div>
  ),
};
